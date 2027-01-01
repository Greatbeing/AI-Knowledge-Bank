/**
 * 连接层（Connections）—— 能力单元之间的边。
 *
 * 「规模与连接产生涌现」：只有点（616 条能力单元）不算数，得有边。
 * 边分六种，每条带 grade（证据等级）与出处，不编造：
 *
 *   本仓库确定性推导（lib 自己算）：
 *     reference  A 的文本（description / summary）点名了 B 的 name —— 有向 A → B。grade=medium。
 *                只认带连字符且 >= 5 字符的名字：单词名（diagnose / refactor / screenshot）
 *                在正文里当普通词出现，会造出大量假边。
 *     sibling    同族：去掉 skill-<org>- 前缀后共享 >= 2 个前导词、长度差 <= 1 —— 无向。grade=weak。
 *     co_use     复用事件里同时出现的组合（实测证据，复用 lib/selection.mjs 的 deriveCombinations）—— 无向。grade=strong。
 *   来自 skillseco network（data/connections-skillseco.json，七层关系图，embedding 相似度）：
 *     niche      触发描述语义相似（生态位相邻/重叠）—— 无向。grade=medium。
 *     substitute 同 role 的替代候选（竞争不是连接，按 skillseco 的口径单列）—— 无向。grade=weak。
 *     bridge     跨家族跨 role 的桥（派生层，不独立增加连通性）—— 无向。grade=medium。
 *
 * 纯函数：不读文件、不联网、不改入参。没有就如实为空，不填充。
 */

import { deriveCombinations } from './selection.mjs';

export const CONNECTION_SCHEMA_VERSION = '1.0';
export const CONNECTION_TYPES = ['reference', 'sibling', 'niche', 'substitute', 'bridge', 'co_use'];

const MIN_NAME_LENGTH = 5;
const SNIPPET_RADIUS = 36;

function norm(value) {
  return String(value || '').toLowerCase();
}

function compareStrings(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** 去掉 skill-<org>- 前缀后的族名 token：skill-github-adobe-after-effects-x → [adobe, after, effects, x]。 */
export function familyTokens(id) {
  const parts = String(id || '').split('-');
  return parts.length > 2 ? parts.slice(2) : parts;
}

/** 两个 token 数组的最长公共前缀长度。 */
export function commonPrefixLength(a, b) {
  let k = 0;
  while (k < a.length && k < b.length && a[k] === b[k]) k += 1;
  return k;
}

function snippet(text, index, length) {
  const start = Math.max(0, index - SNIPPET_RADIUS);
  const end = Math.min(text.length, index + length + SNIPPET_RADIUS);
  return text.slice(start, end).replace(/\s+/g, ' ').trim();
}

/**
 * co_use 边：复用事件里同时出现的组合（实测证据）。没有事件就返回 []，不编造。
 *
 * @param {Array} events 复用事件
 * @param {Set|string[]|Map} unitIds 目录里的能力单元 id
 * @returns {Array} 边数组（type: 'co_use'）
 */
export function coUseEdges(events, unitIds) {
  return deriveCombinations(events, unitIds).combinations.map((combo) => ({
    type: 'co_use',
    a: combo.a,
    b: combo.b,
    grade: 'strong',
    evidence: {
      co_use: combo.co_use,
      success: combo.success,
      fail: combo.fail,
      abandoned: combo.abandoned,
      last_at: combo.last_at
    }
  }));
}

/**
 * 推导连接层：目录单元 → 边表。
 *
 * @param {Array} units 能力单元（catalog.local.json 的 records）
 * @param {Array} events 复用事件（只读；空数组则 co_use 为 0，不编造）
 * @param {Array} extraEdges 额外边（来自 skillseco network 的 niche / substitute / bridge，a/b 已是 unit id）
 * @returns {{ schema_version: string, unit_count: number, edge_count: number, by_type: object, edges: Array }}
 */
export function deriveConnections(units, events = [], extraEdges = []) {
  const list = Array.isArray(units) ? units.filter((u) => u && u.id) : [];
  const ids = list.map((u) => String(u.id));

  // 能安全「点名」匹配的名字：>= 5 字符且带连字符（否则普通单词会造成大量假边）。
  const named = list
    .map((u) => ({ id: String(u.id), name: norm(u.name) }))
    .filter((x) => x.name.length >= MIN_NAME_LENGTH && x.name.includes('-'));

  const edges = [];
  const seen = new Set();

  // 1) reference —— 文本点名（有向）
  for (const unit of list) {
    const fields = [['description', unit.description], ['summary', unit.summary]];
    for (const [field, value] of fields) {
      const text = norm(value);
      if (!text) continue;
      for (const target of named) {
        if (target.id === String(unit.id)) continue;
        const idx = text.indexOf(target.name);
        if (idx < 0) continue;
        const key = `reference\u0000${unit.id}\u0000${target.id}`;
        if (seen.has(key)) continue;
        seen.add(key);
        edges.push({
          type: 'reference',
          a: String(unit.id),
          b: target.id,
          grade: 'medium',
          evidence: { field, snippet: snippet(text, idx, target.name.length) }
        });
      }
    }
  }

  // 2) sibling —— 同族（无向）
  const families = list.map((u) => ({ id: String(u.id), tokens: familyTokens(u.id) }));
  for (let i = 0; i < families.length; i += 1) {
    for (let j = i + 1; j < families.length; j += 1) {
      const left = families[i];
      const right = families[j];
      if (!left.tokens.length || !right.tokens.length) continue;
      const k = commonPrefixLength(left.tokens, right.tokens);
      if (k < 2) continue;
      if (k < Math.min(left.tokens.length, right.tokens.length) - 1) continue;
      if (Math.abs(left.tokens.length - right.tokens.length) > 1) continue;
      const a = compareStrings(left.id, right.id) <= 0 ? left.id : right.id;
      const b = a === left.id ? right.id : left.id;
      const key = `sibling\u0000${a}\u0000${b}`;
      if (seen.has(key)) continue;
      seen.add(key);
      edges.push({
        type: 'sibling',
        a,
        b,
        grade: 'weak',
        evidence: { shared_prefix: left.tokens.slice(0, k).join('-') }
      });
    }
  }

  // 3) co_use —— 复用事件里的真实组合（无向，来自 deriveCombinations）
  for (const edge of coUseEdges(events, ids)) edges.push(edge);

  // 4) 额外边（skillseco network 的 niche / substitute / bridge；a/b 已是 unit id）
  const idSet = new Set(ids);
  for (const edge of Array.isArray(extraEdges) ? extraEdges : []) {
    if (!edge || !CONNECTION_TYPES.includes(edge.type)) continue;
    if (!idSet.has(String(edge.a)) || !idSet.has(String(edge.b))) continue;
    const key = `${edge.type}\u0000${edge.a}\u0000${edge.b}`;
    if (seen.has(key)) continue;
    seen.add(key);
    edges.push(edge);
  }

  const order = new Map(CONNECTION_TYPES.map((type, i) => [type, i]));
  edges.sort((x, y) => (order.get(x.type) - order.get(y.type))
    || compareStrings(x.a, y.a)
    || compareStrings(x.b, y.b));

  const by_type = Object.fromEntries(CONNECTION_TYPES.map((type) => [
    type,
    edges.filter((edge) => edge.type === type).length
  ]));

  return {
    schema_version: CONNECTION_SCHEMA_VERSION,
    unit_count: list.length,
    edge_count: edges.length,
    by_type,
    edges
  };
}

/**
 * 每个单元在边表里的度数（有向边出边 + 入边都算；无向边算一次）。
 * 供报告/排查用，不写回目录。
 *
 * @param {{ edges: Array }} connections deriveConnections 的输出
 * @returns {Array<{ id: string, degree: number, by_type: object }>}
 */
export function degreeTable(connections) {
  const table = new Map();
  const touch = (id) => {
    let row = table.get(id);
    if (!row) {
      row = { id, degree: 0, by_type: {} };
      table.set(id, row);
    }
    return row;
  };
  for (const edge of (connections && Array.isArray(connections.edges) ? connections.edges : [])) {
    for (const id of [edge.a, edge.b]) {
      const row = touch(String(id));
      row.degree += 1;
      row.by_type[edge.type] = (row.by_type[edge.type] || 0) + 1;
    }
  }
  return [...table.values()].sort((x, y) => (y.degree - x.degree) || compareStrings(x.id, y.id));
}
