/**
 * 选择机制 apply 回路 —— 把 evaluateSelection 的提案落成可审计、幂等、可 dry-run 的状态迁移记录。
 *
 * 本模块只做纯数据变换：零依赖、无 I/O、不修改入参、不写文件。
 * 账本写入由 scripts/selection-apply.mjs --write 负责；目录状态覆盖由
 * scripts/build-catalog.mjs 读取 data/selection-applied.json 完成。
 *
 * 幂等键：asset_id + to + evidence 签名（canonical JSON）。账本里已有同签名记录 → skip。
 * dry-run：opts.dryRun === true 时只算 applied / skipped，不把新记录并入 log。
 */
import { evaluateSelection } from './selection.mjs';

function canonicalJson(value) {
  if (value === undefined) return 'null';
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  const keys = Object.keys(value).filter((key) => value[key] !== undefined).sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(value[key])}`).join(',')}}`;
}

/** 证据签名：对 evidence 做键序稳定的 canonical JSON，同一批事件得到同一签名。 */
export function evidenceSignature(evidence) {
  return canonicalJson(Array.isArray(evidence) ? evidence : []);
}

/** 提案签名：asset_id + to + evidence 签名（不含 from / action / reason）。 */
export function proposalSignature(record) {
  return `${String(record?.asset_id ?? '')}\u0000${String(record?.to ?? '')}\u0000${evidenceSignature(record?.evidence)}`;
}

/** 把账本输入规整成数组：接受数组本身，或 { applied: [...] } / { log: [...] } / { records: [...] }。 */
export function normalizeAppliedLog(appliedLog) {
  if (Array.isArray(appliedLog)) return appliedLog.filter((entry) => entry && typeof entry === 'object');
  if (appliedLog && typeof appliedLog === 'object') {
    for (const key of ['applied', 'log', 'applied_log', 'appliedLog', 'records']) {
      if (Array.isArray(appliedLog[key])) return appliedLog[key].filter((entry) => entry && typeof entry === 'object');
    }
  }
  return [];
}

function resolveAt(opts = {}) {
  const explicit = opts.at ?? opts.now;
  if (explicit instanceof Date) return explicit.toISOString();
  if (typeof explicit === 'string' && explicit) return explicit;
  return new Date().toISOString();
}

/**
 * 把 evaluateSelection 的提案转成 applied 记录。
 *
 * @param {Array} units 能力单元
 * @param {Array} events 复用事件
 * @param {Array|object} [appliedLog] 已有账本（append-only）
 * @param {object} [opts] 传给 evaluateSelection 的阈值覆盖，另支持 at / now / dryRun
 * @returns {{ applied: Array, skipped: Array, log: Array }}
 */
export function applySelection(units, events, appliedLog = [], opts = {}) {
  const options = opts && typeof opts === 'object' ? opts : {};
  const existing = normalizeAppliedLog(appliedLog);
  const report = evaluateSelection(units, events, options);
  const seen = new Set(existing.map(proposalSignature));
  const at = resolveAt(options);
  const applied = [];
  const skipped = [];

  for (const proposal of report.proposals) {
    const signature = proposalSignature(proposal);
    if (seen.has(signature)) {
      skipped.push(proposal);
      continue;
    }
    seen.add(signature);
    applied.push({
      at,
      asset_id: proposal.asset_id,
      from: proposal.from,
      to: proposal.to,
      action: proposal.action,
      reason: proposal.reason,
      evidence: proposal.evidence
    });
  }

  const log = options.dryRun ? [...existing] : [...existing, ...applied];
  return { applied, skipped, log };
}

/**
 * 状态 override 层：asset_id 命中的 unit，把 lifecycle.state 覆盖为账本里最后一条记录的 to。
 * 纯函数：返回新数组与新 unit 对象，不改入参。
 */
export function applyLifecycleOverrides(units, appliedLog = []) {
  const overrides = new Map();
  for (const record of normalizeAppliedLog(appliedLog)) {
    if (!record.asset_id || typeof record.to !== 'string' || !record.to) continue;
    overrides.set(String(record.asset_id), record.to);
  }
  return (Array.isArray(units) ? units : []).map((unit) => {
    if (!unit || !overrides.has(String(unit.id))) return unit;
    const state = overrides.get(String(unit.id));
    const lifecycle = unit.lifecycle && typeof unit.lifecycle === 'object' && !Array.isArray(unit.lifecycle)
      ? { ...unit.lifecycle, state }
      : { state };
    return { ...unit, lifecycle };
  });
}
