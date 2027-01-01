/**
 * 进化度量（Metrics）—— 把「复用率 / 组合增益 / 资产半衰期」从定义变成可复现的数字。
 *
 * 只做纯数据变换：无依赖、无网络、不写文件。输入是能力单元目录 + 复用事件（只读），
 * 输出是一份可核对的度量报告；没有数据就如实为 null / 0，不生成填充值。
 *
 * 三项度量（docs/POSITIONING.md「度量 / Metrics」）：
 *   reuse            复用率：资产被真实使用的频率与覆盖面（按 asset_id 汇总）。
 *   combination_gain 组合增益：组合使用（事件带目录内 partner）相对单用的成功率差。
 *   half_life        资产半衰期：以假设的证据半衰期对复用证据做时间衰减，给出每个资产的
 *                    「剩余证据量」；实测存活时间（晋升 → 降级/淘汰）需要状态变更记录，
 *                    事件里目前没有，因此 measured_days 恒为 null（不编造）。
 *
 * 假设常量（导出，供文档/测试/CLI 引用；opts 可覆盖）：
 *   HALF_LIFE_DAYS —— 证据半衰期假设：90 天后复用证据权重减半（0.5^(age_days / 90)）。
 *   这是假设，不是实测值。
 */

import { deriveCombinations } from './selection.mjs';
import { UNIT_BUCKETS, unitBucket } from './capability-unit.mjs';

/** 证据半衰期假设（天）：事件权重 0.5^(age_days / HALF_LIFE_DAYS)。假设值，不是实测。 */
export const HALF_LIFE_DAYS = 90;

/** 度量假设常量（导出，供文档/测试/CLI 引用；opts 可覆盖）。 */
export const METRICS_ASSUMPTIONS = {
  half_life_days: HALF_LIFE_DAYS
};

const MS_PER_DAY = 86400000;

function compareStrings(a, b) {
  const left = String(a);
  const right = String(b);
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
}

function round(value) {
  return Number(value.toFixed(4));
}

/** 用 opts 覆盖默认假设（opts.assumptions.* 或 opts.* 均可带 half_life_days）。 */
export function resolveAssumptions(opts = {}) {
  const source = opts && opts.assumptions ? opts.assumptions : (opts || {});
  const raw = Number(source.half_life_days);
  const halfLifeDays = Number.isFinite(raw) && raw > 0 ? raw : METRICS_ASSUMPTIONS.half_life_days;
  return { half_life_days: halfLifeDays };
}

function normalizeEvents(events) {
  const list = Array.isArray(events) ? events : [];
  const out = [];
  list.forEach((event, index) => {
    if (!event || typeof event !== 'object' || !event.asset_id) return;
    out.push({
      asset_id: String(event.asset_id),
      partners: Array.isArray(event.partners) ? event.partners.map(String).filter(Boolean) : [],
      result: String(event.result || ''),
      caller: event.caller === null || event.caller === undefined ? null : String(event.caller),
      at: event.at === null || event.at === undefined ? '' : String(event.at),
      index
    });
  });
  return out;
}

/** 按 at 升序；at 相同时保持输入顺序（稳定排序）。 */
function sortByAt(a, b) {
  return compareStrings(a.at, b.at) || a.index - b.index;
}

function resolveAsOf(opts, events) {
  const raw = opts && opts.now !== undefined && opts.now !== null ? Date.parse(String(opts.now)) : NaN;
  if (Number.isFinite(raw)) return raw;
  return events.reduce((max, event) => Math.max(max, Date.parse(event.at)), -Infinity);
}

/**
 * 复用率：至少有一条 success 事件的目录单元数 / 总单元数（used_assets / coverage）。
 * by_asset 仍按 asset_id 汇总全部事件（含 fail / abandoned），便于对照。
 */
function computeReuse(unitIds, normalized, unitsTotal) {
  const usedAssets = new Set();
  const callers = new Set();
  const byAsset = new Map();
  let success = 0;
  let fail = 0;
  let abandoned = 0;

  for (const event of normalized) {
    if (event.result === 'success' && unitIds.has(event.asset_id)) usedAssets.add(event.asset_id);
    if (event.caller) callers.add(event.caller);
    if (event.result === 'success') success += 1;
    else if (event.result === 'fail') fail += 1;
    else if (event.result === 'abandoned') abandoned += 1;

    let row = byAsset.get(event.asset_id);
    if (!row) {
      row = { asset_id: event.asset_id, total: 0, success: 0, fail: 0, abandoned: 0 };
      byAsset.set(event.asset_id, row);
    }
    row.total += 1;
    if (row[event.result] !== undefined) row[event.result] += 1;
  }

  const total = normalized.length;
  return {
    used_assets: usedAssets.size,
    coverage: unitsTotal ? round(usedAssets.size / unitsTotal) : 0,
    events_per_unit: unitsTotal ? round(total / unitsTotal) : 0,
    success,
    fail,
    abandoned,
    success_rate: total ? round(success / total) : null,
    callers: callers.size,
    by_asset: [...byAsset.values()].sort((a, b) => (b.total - a.total) || compareStrings(a.asset_id, b.asset_id))
  };
}

/**
 * 组合增益：事件带目录内 partner（且不是自身）算「组合使用」，其余算「单用」。
 * gain = 组合成功率 - 单用成功率；任一侧没有事件就无法比较，返回 null（不编造）。
 */
function computeCombinationGain(unitIds, normalized, combinations) {
  let combinedEvents = 0;
  let soloEvents = 0;
  let combinedSuccess = 0;
  let soloSuccess = 0;

  for (const event of normalized) {
    const combined = unitIds.has(event.asset_id)
      && event.partners.some((partner) => unitIds.has(partner) && partner !== event.asset_id);
    if (combined) {
      combinedEvents += 1;
      if (event.result === 'success') combinedSuccess += 1;
    } else {
      soloEvents += 1;
      if (event.result === 'success') soloSuccess += 1;
    }
  }

  if (!combinedEvents || !soloEvents) return null;
  const combinedRate = combinedSuccess / combinedEvents;
  const soloRate = soloSuccess / soloEvents;
  return {
    combined_events: combinedEvents,
    solo_events: soloEvents,
    combined_success_rate: round(combinedRate),
    solo_success_rate: round(soloRate),
    gain: round(combinedRate - soloRate),
    pairs: combinations.map((edge) => ({
      ...edge,
      success_rate: edge.co_use ? round(edge.success / edge.co_use) : null
    }))
  };
}

/**
 * 资产半衰期：按假设的证据半衰期对复用证据做时间衰减。
 * 只统计 at 可解析的事件；没有带时间的事件时返回 null。
 * measured_days 需要状态变更记录（晋升 → 降级/淘汰），事件里没有，恒为 null。
 */
function computeHalfLife(assumptions, timed, opts) {
  if (!timed.length) return null;
  const asOfMs = resolveAsOf(opts, timed);
  if (!Number.isFinite(asOfMs)) return null;
  const halfLifeDays = assumptions.half_life_days;
  const perAsset = new Map();
  let decayedEvents = 0;
  let decayedSuccess = 0;

  for (const event of timed) {
    const atMs = Date.parse(event.at);
    const ageDays = Math.max(0, (asOfMs - atMs) / MS_PER_DAY);
    const weight = Math.pow(0.5, ageDays / halfLifeDays);
    decayedEvents += weight;
    if (event.result === 'success') decayedSuccess += weight;

    let row = perAsset.get(event.asset_id);
    if (!row) {
      row = { asset_id: event.asset_id, events: 0, success: 0, last_at: event.at, lastMs: atMs, decayed_events: 0, decayed_success: 0 };
      perAsset.set(event.asset_id, row);
    }
    row.events += 1;
    if (event.result === 'success') {
      row.success += 1;
      row.decayed_success += weight;
    }
    row.decayed_events += weight;
    if (atMs > row.lastMs) {
      row.lastMs = atMs;
      row.last_at = event.at;
    }
  }

  const assets = [...perAsset.values()]
    .sort((a, b) => compareStrings(a.asset_id, b.asset_id))
    .map((row) => {
      const ageDays = Math.max(0, (asOfMs - row.lastMs) / MS_PER_DAY);
      return {
        asset_id: row.asset_id,
        events: row.events,
        success: row.success,
        last_at: row.last_at,
        age_days: round(ageDays),
        weight: round(Math.pow(0.5, ageDays / halfLifeDays)),
        decayed_events: round(row.decayed_events),
        decayed_success: round(row.decayed_success)
      };
    });

  return {
    assumption_days: halfLifeDays,
    as_of: new Date(asOfMs).toISOString(),
    measured_days: null,
    decayed_events: round(decayedEvents),
    decayed_success: round(decayedSuccess),
    assets
  };
}

/** 对一组单元 + 已归一化事件做度量（顶层与每个来源桶共用同一套计算）。 */
function evaluateSlice(unitList, normalized, assumptions, opts) {
  const unitIds = new Set();
  for (const unit of unitList) {
    if (unit && unit.id) unitIds.add(String(unit.id));
  }
  const unitsTotal = unitIds.size;

  const unknown = new Set();
  for (const event of normalized) {
    if (!unitIds.has(event.asset_id)) unknown.add(event.asset_id);
  }

  const combinations = deriveCombinations(normalized, unitIds).combinations;
  const timed = normalized.filter((event) => Number.isFinite(Date.parse(event.at)));

  return {
    assumptions,
    events_count: normalized.length,
    units_total: unitsTotal,
    unknown_assets: [...unknown].sort(compareStrings),
    reuse: computeReuse(unitIds, normalized, unitsTotal),
    combination_gain: computeCombinationGain(unitIds, normalized, combinations),
    half_life: computeHalfLife(assumptions, timed, opts)
  };
}

/**
 * 进化度量主入口：给目录单元 + 复用事件，算出复用率 / 组合增益 / 资产半衰期。
 * 纯函数：不改入参、不写文件、不联网。返回形状对齐 lib/selection.mjs 的 evaluateSelection。
 * buckets 按来源分桶（lib/capability-unit.mjs 的 unitBucket）：self = id 不以 "skill-" 开头，
 * imported = id 以 "skill-" 开头；每桶与顶层同构，单元与事件都按同一 id 规则分桶。
 *
 * @param {Array} units 能力单元（至少带 id）
 * @param {Array} events 复用事件（asset_id / partners / result / caller / at）
 * @param {object} [opts] { now, half_life_days } 或 { now, assumptions: { half_life_days } }
 * @returns {{ assumptions: object, events_count: number, units_total: number, unknown_assets: string[], reuse: object, combination_gain: object|null, half_life: object|null, buckets: { self: object, imported: object } }}
 */
export function evaluateMetrics(units, events, opts = {}) {
  const assumptions = resolveAssumptions(opts);
  const unitList = Array.isArray(units) ? units : [];
  const normalized = normalizeEvents(events).sort(sortByAt);

  const buckets = {};
  for (const bucket of UNIT_BUCKETS) {
    const bucketUnits = unitList.filter((unit) => unit && unit.id && unitBucket(unit.id) === bucket);
    const bucketEvents = normalized.filter((event) => unitBucket(event.asset_id) === bucket);
    buckets[bucket] = evaluateSlice(bucketUnits, bucketEvents, assumptions, opts);
  }

  return {
    ...evaluateSlice(unitList, normalized, assumptions, opts),
    buckets
  };
}
