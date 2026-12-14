#!/usr/bin/env node
/**
 * dev-server.mjs — AI Knowledge Bank 本地轻量数据服务（零依赖）
 *
 * 目的：不依赖云账号，在本地把「三库 + 读写 API」跑起来，验证产品可用。
 * 数据落在 data/db.json；接口契约与 functions/api/[[path]].js 对齐，前端无需大改即可接。
 * 生产可把 store 换成 Cloudflare D1，接口层不变。
 *
 * 用法：node server/dev-server.mjs   （默认 http://127.0.0.1:4319）
 * 环境：PORT 可改端口。
 */
import { readFileSync, writeFileSync, existsSync, statSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { dirname, resolve, join, extname, normalize } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const dbPath = join(root, 'data', 'db.json');
const PORT = process.env.PORT ? Number(process.env.PORT) : 4319;
const VAULT_KEY = { knowledge: 'knowledge', tool: 'tools', case: 'cases' };
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.webmanifest': 'application/manifest+json' };

const load = () => JSON.parse(readFileSync(dbPath, 'utf8'));
const save = (db) => writeFileSync(dbPath, JSON.stringify(db, null, 2) + '\n', 'utf8');
const uid = (p) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

function counts(db, id) {
  const sig = db.signals.filter((s) => s.node_id === id);
  const n = (t) => sig.filter((s) => s.type === t).length;
  return { validated: n('validated'), used: n('used'), forked: n('forked'), disputed: n('disputed') };
}
function decorate(db, n) {
  const c = counts(db, n.id);
  // 诚实性规则：seed 信号是作者自验痕迹，不是外部验证分数 → 不编造 confidence 百分比，
  // 只在有真实外部信号（非 seed actor）时计算分数。
  const external = c.validated - db.signals.filter((s) => s.node_id === n.id && s.type === 'validated' && s.actor === 'seed').length;
  const usedExternal = db.signals.filter((s) => s.node_id === n.id && s.type === 'used' && s.actor !== 'seed').length;
  const hasExternalEvidence = external > 0 || usedExternal > 0;
  const conf = hasExternalEvidence
    ? Math.max(40, Math.min(96, 55 + external * 8 + usedExternal * 3 - c.disputed * 10))
    : null;
  return {
    id: n.id, vault_type: n.vault_type, title: n.title, summary: n.summary,
    recommendation_reason: n.recommendation_reason || '',
    trust_score: conf == null ? null : conf / 100, emergence_level: null, confidence: conf,
    validation_status: hasExternalEvidence ? 'externally-validated' : (n.status === 'validated' ? 'self-validated' : n.status),
    source_refs: n.source_refs || [], scenario_tags: n.scenario_tags || [], language: n.language || 'zh',
    validation_count: c.validated, fork_count: c.forked, merge_count: 0,
    status: n.status || 'validated', created_at: n.created_at, updated_at: n.updated_at || n.created_at
  };
}
function vaultPayload(db, locale) {
  const b = { knowledge: [], tools: [], cases: [] };
  for (const n of db.nodes) if (n.status !== 'draft' && n.status !== 'rejected') b[VAULT_KEY[n.vault_type]].push(decorate(db, n));
  return { ok: true, source: 'local', locale, vaults: b, stats: { knowledge: b.knowledge.length, tools: b.tools.length, cases: b.cases.length, total: db.nodes.length }, generatedAt: new Date().toISOString() };
}
function searchPayload(db, q, locale, limit) {
  const query = (q || '').toLowerCase().trim();
  // 本地服务用子串匹配做快速验证；线上 API 使用 filterNodes 的 n-gram 排序。
  // 两者的响应结构保持一致（results），前端无需区分数据来源。
  const hit = (n) => !query || [n.title, n.summary, n.recommendation_reason, ...(n.scenario_tags || []), ...(n.source_refs || [])].join(' ').toLowerCase().includes(query);
  const b = { knowledge: [], tools: [], cases: [] };
  for (const n of db.nodes) if (n.status !== 'draft' && n.status !== 'rejected' && hit(n)) b[VAULT_KEY[n.vault_type]].push(decorate(db, n));
  for (const k of Object.keys(b)) b[k] = b[k].slice(0, limit);
  const synthesis = query
    ? `针对“${q}”，先从知识库形成判断框架，再选择工具库的执行路径，最后用案例库的真实结果验证。`
    : '按三库顺序浏览：先理解判断框架，再选择执行路径，最后用案例证据核对。';
  return { ok: true, source: 'local', query: q || '', locale, results: b, synthesis, generatedAt: new Date().toISOString() };
}
// Catalog mirrors the production /api/catalog contract: same filters, page
// shape and item envelope, so local verification exercises the real surface.
const CATALOG_VAULT_ALIASES = { tools: 'tool', cases: 'case' };
function catalogItem(db, n) {
  const decorated = decorate(db, n);
  const kind = n.kind || n.vault_type;
  return {
    ...decorated,
    kind,
    verification: { status: decorated.validation_status || 'unverified' }
  };
}
function catalogPayload(db, url) {
  const query = (url.searchParams.get('q') || '').trim();
  const needle = query.toLowerCase();
  const vaultParam = url.searchParams.get('vault');
  const kindParam = url.searchParams.get('kind');
  const limit = Math.max(1, Math.min(50, Number(url.searchParams.get('limit') || 12) || 12));
  const cursor = Math.max(0, Math.floor(Number(url.searchParams.get('cursor') || 0)) || 0);
  const vault = vaultParam ? (CATALOG_VAULT_ALIASES[vaultParam] || vaultParam) : '';
  const kind = kindParam ? (CATALOG_VAULT_ALIASES[kindParam] || kindParam) : '';
  const filtered = db.nodes.filter((n) => {
    if (vault && n.vault_type !== vault) return false;
    if (kind && (n.kind || n.vault_type) !== kind) return false;
    if (!needle) return true;
    return [n.title, n.summary, n.recommendation_reason, ...(n.scenario_tags || []), ...(n.source_refs || [])]
      .join(' ').toLowerCase().includes(needle);
  });
  const pageNodes = filtered.slice(cursor, cursor + limit);
  const items = pageNodes.map((n) => catalogItem(db, n));
  const nextCursor = cursor + items.length < filtered.length ? cursor + items.length : null;
  return {
    ok: true,
    source: 'local',
    locale: url.searchParams.get('locale') || 'bilingual',
    query,
    page: { limit, cursor, nextCursor, total: filtered.length },
    items,
    generatedAt: new Date().toISOString()
  };
}
const json = (res, obj, code = 200) => { res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(obj)); };
function readBody(req) { return new Promise((r) => { let d = ''; req.on('data', (c) => (d += c)); req.on('end', () => { try { r(d ? JSON.parse(d) : {}); } catch { r({}); } }); }); }

const server = createServer(async (req, res) => {
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const p = url.pathname;
  const db = load();

  if (p === '/api/health') {
    const valid = db.nodes.filter((n) => n.status === 'validated').length;
    return json(res, { ok: true, service: 'AI Knowledge Bank (local store)', source: 'local', version: 'local-store-1',
      local: { reachable: true, nodes: db.nodes.length, validated: valid, signals: db.signals.length }, generatedAt: new Date().toISOString() });
  }
  if (p === '/api/vaults') return json(res, vaultPayload(db, url.searchParams.get('locale') || 'zh'));
  if (p.startsWith('/api/vaults/')) {
    const id = decodeURIComponent(p.slice('/api/vaults/'.length));
    const n = db.nodes.find((x) => x.id === id);
    return n ? json(res, { ok: true, source: 'local', node: decorate(db, n) }) : json(res, { ok: false, error: 'not found' }, 404);
  }
  if (p === '/api/search') return json(res, searchPayload(db, url.searchParams.get('q'), url.searchParams.get('locale') || 'zh', Number(url.searchParams.get('limit') || 6)));
  if (p === '/api/catalog') return json(res, catalogPayload(db, url));
  if (p.startsWith('/api/catalog/')) {
    let id = '';
    try {
      id = decodeURIComponent(p.slice('/api/catalog/'.length));
    } catch {
      id = '';
    }
    const n = id ? db.nodes.find((x) => x.id === id) : null;
    return n ? json(res, { ok: true, source: 'local', item: catalogItem(db, n) }) : json(res, { ok: false, source: 'local', item: null, error: 'not_found' }, 404);
  }
  if (p === '/api/leaderboard') {
    const by = {};
    for (const s of db.signals) { by[s.actor || 'seed'] = (by[s.actor || 'seed'] || 0) + 1; }
    return json(res, { ok: true, source: 'local', leaderboard: Object.entries(by).map(([actor, n]) => ({ actor, contributions: n })).sort((a, b) => b.contributions - a.contributions) });
  }

  // 读取：节点列表（可按 status 过滤，供贡献/审核界面使用）
  if (p === '/api/nodes' && req.method === 'GET') {
    const status = url.searchParams.get('status');
    const list = db.nodes.filter((n) => !status || n.status === status).map((n) => decorate(db, n));
    return json(res, { ok: true, source: 'local', count: list.length, nodes: list });
  }
  // 写入：记录社区信号（validated / used / forked / disputed）
  if (p === '/api/community-signals' && req.method === 'POST') {
    const body = await readBody(req);
    const node = db.nodes.find((x) => x.id === body.nodeId);
    if (!node) return json(res, { ok: false, error: 'node not found' }, 404);
    const type = body.signalType || body.type || 'validated';
    if (!['validated', 'used', 'forked', 'disputed'].includes(type)) return json(res, { ok: false, error: 'bad signalType' }, 400);
    const sig = { id: uid('sig'), node_id: node.id, type, actor: body.actor || 'anonymous', at: new Date().toISOString() };
    db.signals.push(sig); save(db);
    return json(res, { ok: true, source: 'local', recorded: true, signal: sig, node: decorate(db, node) });
  }
  // 写入：提交新知识节点（进入 pending 审核）
  if (p === '/api/nodes' && req.method === 'POST') {
    const b = await readBody(req);
    if (!b.title || !b.summary || !['knowledge', 'tool', 'case'].includes(b.vault_type)) return json(res, { ok: false, error: 'title/summary/vault_type required' }, 400);
    const now = new Date().toISOString();
    const node = { id: uid(b.vault_type), vault_type: b.vault_type, title: String(b.title).slice(0, 160), summary: String(b.summary).slice(0, 1200), recommendation_reason: b.recommendation_reason || '', source_refs: b.source_refs || [], scenario_tags: b.scenario_tags || [], language: b.language || 'zh', status: 'pending', created_at: now, updated_at: now };
    db.nodes.push(node); save(db);
    return json(res, { ok: true, source: 'local', node: decorate(db, node) });
  }
  // 写入：审核节点（approve → validated / reject）
  if (/^\/api\/nodes\/[^/]+\/validate$/.test(p) && req.method === 'POST') {
    const id = decodeURIComponent(p.split('/')[3]);
    const b = await readBody(req);
    const node = db.nodes.find((x) => x.id === id);
    if (!node) return json(res, { ok: false, error: 'node not found' }, 404);
    if (b.decision === 'reject') { node.status = 'rejected'; }
    else { node.status = 'validated'; db.signals.push({ id: uid('sig'), node_id: id, type: 'validated', actor: b.actor || 'reviewer', at: new Date().toISOString() }); }
    node.updated_at = new Date().toISOString(); save(db);
    return json(res, { ok: true, source: 'local', node: decorate(db, node) });
  }

  // 静态文件
  let rel = decodeURIComponent(p);
  if (rel === '/' || rel === '') rel = '/index.html';
  const filePath = normalize(join(root, rel));
  if (!filePath.startsWith(root)) { res.writeHead(403); return res.end('forbidden'); }
  if (existsSync(filePath) && statSync(filePath).isFile()) {
    res.writeHead(200, { 'content-type': MIME[extname(filePath).toLowerCase()] || 'application/octet-stream' });
    return res.end(readFileSync(filePath));
  }
  res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }); res.end('404 ' + rel);
});
server.listen(PORT, '127.0.0.1', () => console.log(`[akb] local data server → http://127.0.0.1:${PORT}  （db: data/db.json）`));
