/**
 * 选择机制（Selection）—— 把「用结果选择」从口号变成可执行、可复现、可证伪的规则引擎。
 *
 * 每一条晋升 / 降级 / 淘汰都必须带着它的证据事件；没证据就不提案（0 条事件 → 0 提案）。
 * 本模块只做纯数据变换：无依赖、无网络、不写文件，不修改任何目录数据（只出建议）。
 *
 * 规则（阈值见 SELECTION_THRESHOLDS，可用 opts 覆盖）：
 *   状态机（按 data/catalog.local.json 里实际存在的状态映射）：
 *     晋升 promote：discovered | verified → validated
 *     降级 demote： validated | verified → deprecated
 *     淘汰 retire：  deprecated → retired（终态，不再出提案）
 *     其它状态（未知 / candidate / retired）不提案。
 *   阈值（按 asset_id 聚合该资产的全部事件，按 at 升序）：
 *     promote：success >= 3 且 distinct callers >= 2 且 成功率 >= 0.75
 *     demote： total >= 3 且 成功率 < 0.5（非 success = fail 或 abandoned）
 *     retire： 当前状态是 deprecated 且 末尾连续非 success >= 3
 *   判定顺序：retired 跳过 → retire → demote → promote；一条资产一次最多一个提案。
 *   事件里的 asset_id 不在目录里 → 进 unknown_assets，不提案。
 *
 * 组合关系（deriveCombinations）：
 *   事件里的 asset_id 与每个 partner 配对；两端都在目录 unitIds 里且不相等才算一条边。
 *   partner 不在目录里 → 收进 unresolved_partners（去重、排序），不算边。
 *   只算「建议」，不写回 data/catalog.local.json。
 */

/** 阈值常量（导出，供文档/测试/CLI 引用；opts 可覆盖任意子项）。 */
export const SELECTION_THRESHOLDS = {
  promote: { min_success: 3, min_callers: 2, min_success_rate: 0.75 },
  demote: { min_total: 3, max_success_rate: 0.5 },
  retire: { trailing_non_success: 3 }
};

/** 状态机的迁移表：动作 → { from: [起始状态], to: 目标状态 }。 */
export const SELECTION_TRANSITIONS = {
  promote: { from: ['discovered', 'verified'], to: 'validated' },
  demote: { from: ['validated', 'verified'], to: 'deprecated' },
  retire: { from: ['deprecated'], to: 'retired' }
};

const RESULTS = ['success', 'fail', 'abandoned'];

/** 目录单元的生命状态：兼容 lifecycle.state（对象）/ lifecycle（字符串）/ state。 */
export function unitState(unit) {
  const lifecycle = unit?.lifecycle;
  if (typeof lifecycle === 'string') return lifecycle;
  if (lifecycle && typeof lifecycle === 'object' && typeof lifecycle.state === 'string') return lifecycle.state;
  if (typeof unit?.state === 'string') return unit.state;
  return '';
}

/** 用 opts 覆盖默认阈值（opts.thresholds 或 opts 自身都可以带 promote/demote/retire 子项）。 */
export function resolveThresholds(opts = {}) {
  const source = opts && opts.thresholds ? opts.thresholds : (opts || {});
  const merge = (base, override) => ({ ...base, ...(override && typeof override === 'object' ? override : {}) });
  return {
    promote: merge(SELECTION_THRESHOLDS.promote, source.promote),
    demote: merge(SELECTION_THRESHOLDS.demote, source.demote),
    retire: merge(SELECTION_THRESHOLDS.retire, source.retire)
  };
}

function compareStrings(a, b) {
  const left = String(a);
  const right = String(b);
  if (left < right) return -1;
  if (left > right) return 1;
  return 0;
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

function percent(rate) {
  return `${Math.round(rate * 100)}%`;
}

function trailingNonSuccess(events) {
  let count = 0;
  for (let i = events.length - 1; i >= 0; i -= 1) {
    if (events[i].result === 'success') break;
    count += 1;
  }
  return count;
}

function evidenceOf(events) {
  return events.map((event) => ({ at: event.at, result: event.result, caller: event.caller }));
}

/** 对单个资产的事件（已按 at 升序）判定它该不该被选择：返回 null 或一个提案。 */
function decide(assetId, fromState, events, thresholds) {
  const total = events.length;
  if (!total) return null;
  if (fromState === 'retired' || fromState === 'unknown' || !fromState) return null;

  const success = events.filter((event) => event.result === 'success').length;
  const rate = success / total;
  const callers = new Set(events.map((event) => event.caller).filter(Boolean)).size;
  const evidence = evidenceOf(events);
  const base = { asset_id: assetId, from: fromState };

  // 1. retire：deprecated 且末尾连续非 success >= 阈值（终态）。
  const { from: retireFrom, to: retireTo } = SELECTION_TRANSITIONS.retire;
  if (retireFrom.includes(fromState)) {
    const trailing = trailingNonSuccess(events);
    if (trailing >= thresholds.retire.trailing_non_success) {
      return {
        ...base,
        to: retireTo,
        action: 'retire',
        reason: `当前 ${fromState}，末尾连续 ${trailing} 条非 success（阈值 >=${thresholds.retire.trailing_non_success}）`,
        evidence
      };
    }
  }

  // 2. demote：total >= 阈值 且 成功率 < 阈值（非 success = fail 或 abandoned）。
  const demoteRule = SELECTION_TRANSITIONS.demote;
  const demoteThreshold = thresholds.demote;
  if (demoteRule.from.includes(fromState)
    && total >= demoteThreshold.min_total
    && rate < demoteThreshold.max_success_rate) {
    return {
      ...base,
      to: demoteRule.to,
      action: 'demote',
      reason: `total ${total}，success ${success}/${total}，成功率 ${percent(rate)}（阈值 total>=${demoteThreshold.min_total} 且 成功率<${percent(demoteThreshold.max_success_rate)}）`,
      evidence
    };
  }

  // 3. promote：success >= 阈值 且 distinct callers >= 阈值 且 成功率 >= 阈值。
  const promoteRule = SELECTION_TRANSITIONS.promote;
  const promoteThreshold = thresholds.promote;
  if (promoteRule.from.includes(fromState)
    && success >= promoteThreshold.min_success
    && callers >= promoteThreshold.min_callers
    && rate >= promoteThreshold.min_success_rate) {
    return {
      ...base,
      to: promoteRule.to,
      action: 'promote',
      reason: `success ${success}/${total}，callers ${callers}，成功率 ${percent(rate)}（阈值 success>=${promoteThreshold.min_success} 且 callers>=${promoteThreshold.min_callers} 且 成功率>=${percent(promoteThreshold.min_success_rate)}）`,
      evidence
    };
  }

  return null;
}

/**
 * 组合关系：事件里的 asset_id 与每个 partner 配对，两端都在目录里且不相等才算一条边。
 * 只算「建议」——不写回目录。
 *
 * @param {Array} events 复用事件（只读）
 * @param {Set|string[]|Map} unitIds 目录里的能力单元 id（Set / 数组 / Map<string, *> 均可）
 * @returns {{ combinations: Array, unresolved_partners: string[] }}
 */
export function deriveCombinations(events, unitIds) {
  const ids = unitIds instanceof Set
    ? new Set([...unitIds].map(String))
    : unitIds instanceof Map
      ? new Set([...unitIds.keys()].map(String))
      : new Set((Array.isArray(unitIds) ? unitIds : []).map(String));

  const edges = new Map();
  const unresolved = new Set();

  for (const event of normalizeEvents(events)) {
    const assetInCatalog = ids.has(event.asset_id);
    for (const partner of new Set(event.partners)) {
      if (!ids.has(partner)) {
        unresolved.add(partner);
        continue;
      }
      if (!assetInCatalog || partner === event.asset_id) continue;
      const a = compareStrings(event.asset_id, partner) <= 0 ? event.asset_id : partner;
      const b = a === event.asset_id ? partner : event.asset_id;
      const key = `${a}\u0000${b}`;
      let edge = edges.get(key);
      if (!edge) {
        edge = { a, b, co_use: 0, success: 0, fail: 0, abandoned: 0, last_at: null };
        edges.set(key, edge);
      }
      edge.co_use += 1;
      if (RESULTS.includes(event.result)) edge[event.result] += 1;
      if (edge.last_at === null || compareStrings(event.at, edge.last_at) > 0) {
        edge.last_at = event.at || edge.last_at;
      }
    }
  }

  const combinations = [...edges.values()].sort((x, y) => {
    return (y.co_use - x.co_use) || compareStrings(x.a, y.a) || compareStrings(x.b, y.b);
  });

  return {
    combinations,
    unresolved_partners: [...unresolved].sort(compareStrings)
  };
}

/**
 * 选择机制主入口：给目录单元 + 复用事件，算出带证据的晋升 / 降级 / 淘汰提案与组合建议。
 * 纯函数：不改入参、不写文件、不联网。
 *
 * @param {Array} units 能力单元（至少带 id 与 lifecycle.state）
 * @param {Array} events 复用事件
 * @param {object} [opts] 阈值覆盖（opts.promote / opts.demote / opts.retire，或 opts.thresholds.*）
 * @returns {{ thresholds: object, events_count: number, proposals: Array, combinations: Array, unresolved_partners: string[], unknown_assets: string[] }}
 */
export function evaluateSelection(units, events, opts = {}) {
  const thresholds = resolveThresholds(opts);
  const stateById = new Map();
  for (const unit of Array.isArray(units) ? units : []) {
    if (!unit || !unit.id) continue;
    stateById.set(String(unit.id), unitState(unit));
  }

  const normalized = normalizeEvents(events).sort(sortByAt);
  const unknownAssets = new Set();
  const byAsset = new Map();
  for (const event of normalized) {
    if (!stateById.has(event.asset_id)) {
      unknownAssets.add(event.asset_id);
      continue;
    }
    const list = byAsset.get(event.asset_id);
    if (list) list.push(event);
    else byAsset.set(event.asset_id, [event]);
  }

  const proposals = [];
  for (const [assetId, list] of byAsset) {
    const proposal = decide(assetId, stateById.get(assetId), list, thresholds);
    if (proposal) proposals.push(proposal);
  }
  proposals.sort((x, y) => compareStrings(x.asset_id, y.asset_id));

  const combos = deriveCombinations(normalized, new Set(stateById.keys()));

  return {
    thresholds,
    events_count: normalized.length,
    proposals,
    combinations: combos.combinations,
    unresolved_partners: combos.unresolved_partners,
    unknown_assets: [...unknownAssets].sort(compareStrings)
  };
}
