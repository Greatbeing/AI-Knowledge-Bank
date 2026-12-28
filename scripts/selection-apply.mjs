#!/usr/bin/env node
/**
 * 选择机制 apply CLI —— 把 selection 引擎的提案记入 append-only 账本 data/selection-applied.json。
 *
 * 默认 dry-run：只计算、不写文件。--write 才追加新记录（幂等：同提案不会重复记）。
 * 账本由 scripts/build-catalog.mjs 读取为 lifecycle.state override 层；本脚本不改
 * data/catalog.local.json，也不改 data/db.json / data/compute-recycling.json。
 *
 * 用法：
 *   node scripts/selection-apply.mjs                      # dry-run，人类可读
 *   node scripts/selection-apply.mjs --json               # dry-run，机器可读
 *   node scripts/selection-apply.mjs --write              # 追加到 data/selection-applied.json
 *   node scripts/selection-apply.mjs --events events.json # 离线事件
 *   node scripts/selection-apply.mjs --api <url>          # 线上复用事件
 */
import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { evaluateSelection } from '../lib/selection.mjs';
import { applySelection, normalizeAppliedLog } from '../lib/selection-apply.mjs';
import { DEFAULT_API, loadEvents, loadUnits } from './selection.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_APPLIED = 'data/selection-applied.json';

const USAGE = `用法：
  node scripts/selection-apply.mjs [--dry-run|--write] [--json] [--api <url>] [--events <file>] [--applied <file>] [--now <iso>]

选项：
  --dry-run         只计算不写账本（默认）
  --write           把新 applied 记录追加进账本
  --json            输出机器可读 JSON
  --api <url>       复用事件来源（默认 ${DEFAULT_API}）
  --events <file>   离线读取事件文件（数组，或 { events: [...] }）
  --applied <file>  apply 账本路径（默认 ${DEFAULT_APPLIED}）
  --now <iso>       applied 记录的 at 时间戳（默认当前时间）`;

export function parseArgs(argv = []) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    const key = arg.slice(2);
    if (key === 'json' || key === 'help' || key === 'write' || key === 'dry-run') {
      out[key] = true;
      continue;
    }
    out[key] = argv[i + 1];
    i += 1;
  }
  return out;
}

export async function loadAppliedLog(appliedPath = DEFAULT_APPLIED, root = ROOT) {
  const target = resolve(root, appliedPath);
  try {
    const raw = await readFile(target, 'utf8');
    return normalizeAppliedLog(JSON.parse(raw));
  } catch (error) {
    if (error && error.code === 'ENOENT') return [];
    throw error;
  }
}

function formatReport(result, report, { dryRun, wrote, appliedPath }) {
  const lines = [];
  lines.push(`选择机制 apply 报告 · 复用事件 ${report.events_count} 条`);
  lines.push(`模式：${dryRun ? 'dry-run（不写账本）' : `write（写入 ${appliedPath}）`}`);
  lines.push(`提案 ${report.proposals.length} 条 → applied ${result.applied.length} 条，skipped（已存在）${result.skipped.length} 条`);
  for (const record of result.applied) {
    lines.push(`  + [${record.action}] ${record.asset_id}: ${record.from} → ${record.to}`);
    lines.push(`    at: ${record.at}`);
    lines.push(`    reason: ${record.reason}`);
    lines.push(`    evidence: ${record.evidence.map((e) => `${e.at} ${e.result} ${e.caller ?? '-'}`).join(' | ')}`);
  }
  for (const proposal of result.skipped) {
    lines.push(`  = [${proposal.action}] ${proposal.asset_id}: ${proposal.from} → ${proposal.to}（同一提案已 applied，跳过）`);
  }
  lines.push(`账本 ${appliedPath}：${result.log.length} 条${wrote ? '（已写入）' : '（未写入）'}`);
  if (!report.proposals.length) lines.push('结论：当前 0 提案 → 0 applied。');
  return lines.join('\n');
}

export async function run(argv, { fetchImpl = fetch, root = ROOT, stdout = process.stdout } = {}) {
  const args = parseArgs(argv);
  if (args.help) { stdout.write(USAGE + '\n'); return 0; }

  const write = Boolean(args.write) && !args['dry-run'];
  const dryRun = !write;
  const appliedPath = args.applied || DEFAULT_APPLIED;
  const units = await loadUnits(root);
  const events = await loadEvents({ eventsPath: args.events || null, api: args.api || DEFAULT_API, fetchImpl });
  const existingLog = await loadAppliedLog(appliedPath, root);
  const now = args.now || args.at || undefined;
  const opts = { dryRun, ...(now ? { at: now } : {}) };
  const result = applySelection(units, events, existingLog, opts);
  const report = evaluateSelection(units, events);

  let wrote = false;
  if (write && result.applied.length > 0) {
    await writeFile(resolve(root, appliedPath), JSON.stringify(result.log, null, 2) + '\n', 'utf8');
    wrote = true;
  }

  const payload = {
    ok: true,
    dry_run: dryRun,
    wrote,
    applied_path: appliedPath,
    events_count: report.events_count,
    proposals_count: report.proposals.length,
    applied_count: result.applied.length,
    skipped_count: result.skipped.length,
    applied: result.applied,
    skipped: result.skipped,
    log: result.log
  };
  stdout.write((args.json ? JSON.stringify(payload, null, 2) : formatReport(result, report, { dryRun, wrote, appliedPath })) + '\n');
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  run(process.argv.slice(2)).then((code) => process.exit(code)).catch((err) => {
    process.stderr.write(String(err && err.message ? err.message : err) + '\n');
    process.exit(1);
  });
}
