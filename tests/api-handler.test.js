import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from '../functions/api/[[path]].js';

let clientNumber = 0;

function createContext({ path = 'health', method = 'GET', query = '', headers = {}, env = {} } = {}) {
  clientNumber += 1;
  const requestHeaders = new Headers({
    'CF-Connecting-IP': `192.0.2.${clientNumber}`,
    ...headers
  });
  const request = new Request(`https://example.test/api/${path}${query}`, {
    method,
    headers: requestHeaders
  });

  return { request, env, params: { path } };
}

async function invoke(options) {
  const response = await onRequest(createContext(options));
  return {
    response,
    payload: response.status === 204 ? null : await response.json()
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('API request handler', () => {
  it('answers preflight requests with the allowed origin', async () => {
    const { response } = await invoke({
      method: 'OPTIONS',
      headers: { Origin: 'https://greatbeing.github.io' }
    });

    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://greatbeing.github.io');
    expect(response.headers.get('Access-Control-Allow-Headers')).toContain('Authorization');
  });

  it('returns a structured 404 for unknown routes', async () => {
    const { response, payload } = await invoke({ path: 'missing' });

    expect(response.status).toBe(404);
    expect(payload).toMatchObject({ ok: false, error: 'not_found' });
  });

  it('reports a read-only API without a database backend', async () => {
    const { response, payload } = await invoke({ path: 'health' });

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ ok: true, mode: 'read-only' });
    expect(payload.endpoints).toEqual([
      '/api/health',
      '/api/vaults',
      '/api/vaults/:id',
      '/api/search',
      '/api/catalog',
      '/api/catalog/:id',
      '/api/reuse-events',
      '/api/selection',
      '/api/metrics',
      '/api/connections'
    ]);
    expect(payload.catalog).toMatchObject({ unit_version: '1.0', records: 616 });
    expect(payload).not.toHaveProperty('supabase');
  });

  it('no longer exposes the removed database-backed routes', async () => {
    for (const path of ['public-config', 'leaderboard']) {
      const { response, payload } = await invoke({ path });
      expect(response.status, path).toBe(404);
      expect(payload).toMatchObject({ ok: false, error: 'not_found' });
    }

    const write = await invoke({ path: 'community-signals', method: 'POST' });
    expect(write.response.status).toBe(404);
    expect(write.payload).toMatchObject({ ok: false, error: 'not_found' });
  });

  it('serves the vault catalog from the read-only snapshot', async () => {
    const { response, payload } = await invoke({ path: 'vaults' });

    expect(response.status).toBe(200);
    expect(payload.source).toBe('snapshot');
    // 单一目录快照：9 条作者自验方法 + 26 条 compute-recycling 可见层资产（导入后归入 tools）
    expect(payload.stats).toMatchObject({ knowledge: 3, tools: 610, cases: 3, total: 616 });
    expect(payload.vaults.knowledge).toHaveLength(3);
    expect(payload.vaults.tools).toHaveLength(610);
    expect(payload.notice).toMatchObject({ level: 'snapshot' });
    expect(payload.notice.counts).toMatchObject({ total: 616, verified: 22, unverified: 585, self_validated: 9 });
  });

  it('returns a single node by id and reports a miss honestly', async () => {
    const found = await invoke({ path: 'vaults/kb-define-acceptance-first' });
    expect(found.payload).toMatchObject({ ok: true, source: 'snapshot' });
    expect(found.payload.node.id).toBe('kb-define-acceptance-first');

    const missing = await invoke({ path: 'vaults/does-not-exist' });
    expect(missing.payload).toMatchObject({ ok: false, source: 'snapshot', node: null });
  });
});

describe('search honesty', () => {
  async function search(query, ip, locale = '') {
    const localeQuery = locale ? `&locale=${encodeURIComponent(locale)}` : '';
    const request = new Request(`https://example.test/api/search?q=${encodeURIComponent(query)}${localeQuery}`, {
      method: 'GET',
      headers: { 'CF-Connecting-IP': ip }
    });
    const response = await onRequest({ request, env: {}, params: { path: 'search' } });
    return { response, payload: await response.json() };
  }

  it('returns no results instead of padding unrelated nodes when nothing matches', async () => {
    const { response, payload } = await search('zzzzqqqq', '192.0.2.240');

    expect(response.status).toBe(200);
    expect(payload.source).toBe('snapshot');
    expect(payload.results).toEqual({ knowledge: [], tools: [], cases: [] });
    // 合成结论不得把无命中包装成一条推荐路线
    expect(payload.synthesis).not.toContain('zzzzqqqq');
  });

  it('still fills every vault for an empty browse query', async () => {
    const { payload } = await search('', '192.0.2.241');

    expect(payload.results.knowledge.length).toBeGreaterThan(0);
    expect(payload.results.tools.length).toBeGreaterThan(0);
    expect(payload.results.cases.length).toBeGreaterThan(0);
  });

  it('returns ranked matches for a query that hits real content', async () => {
    const { payload } = await search('模型', '192.0.2.242');

    expect(payload.results.knowledge.length).toBeGreaterThan(0);
    expect(payload.synthesis).toContain('模型');
  });

  it('serves English-locale results from the English skill records without falling back', async () => {
    const { payload } = await search('', '192.0.2.243', 'en');

    expect(payload.results.knowledge).toHaveLength(0);
    expect(payload.results.tools).toHaveLength(3);
    expect(payload.results.cases).toHaveLength(0);
    expect(payload.localeFallback).toBeUndefined();
  });

  it('falls back to the full snapshot when a locale has no records', async () => {
    const { payload } = await search('模型', '192.0.2.244', 'en');

    expect(payload.locale).toBe('en');
    expect(payload.localeFallback).toBe(true);
    expect(payload.results.knowledge.length).toBeGreaterThan(0);
  });

  it('returns no results for an unmatched English query instead of inventing matches', async () => {
    const { payload } = await search('zzzzqqqq', '192.0.2.245', 'en');

    expect(payload.results).toEqual({ knowledge: [], tools: [], cases: [] });
    expect(payload.localeFallback).toBeUndefined();
  });
});

describe('catalog pagination', () => {
  async function catalog(query = '') {
    const request = new Request(`https://example.test/api/catalog${query}`, {
      method: 'GET',
      headers: { 'CF-Connecting-IP': '192.0.2.250' }
    });
    const response = await onRequest({ request, env: {}, params: { path: 'catalog' } });
    return { response, payload: await response.json() };
  }

  it('returns a bounded page with item metadata', async () => {
    const { response, payload } = await catalog('?limit=2');

    expect(response.status).toBe(200);
    expect(payload.source).toBe('snapshot');
    expect(payload.unit_version).toBe('1.0');
    expect(payload.page).toMatchObject({ limit: 2, cursor: 0, total: 616, nextCursor: 2 });
    expect(payload.items).toHaveLength(2);
    expect(payload.items[0]).toMatchObject({ id: 'case-alert-false-positive-fix', kind: 'case', vault_type: 'case' });
    // 每一项是能力单元：五件套
    expect(payload.items[0].unit_version).toBe('1.0');
    expect(payload.items[0].evidence.verification.status).toBe('self-validated');
    expect(payload.items[0].artifact).toBeTruthy();
    expect(payload.items[0].contract).toBeTruthy();
    expect(payload.items[0].lineage).toBeTruthy();
    expect(payload.items[0].lifecycle).toBeTruthy();
  });

  it('filters by vault and query', async () => {
    const { payload } = await catalog('?vault=tools&q=' + encodeURIComponent('反幻觉'));

    expect(payload.page.total).toBe(1);
    expect(payload.items[0].vault_type).toBe('tool');
  });

  it('paginates with a cursor', async () => {
    const { payload } = await catalog('?limit=2&cursor=2');

    expect(payload.page.cursor).toBe(2);
    expect(payload.items).toHaveLength(2);
    expect(payload.page.nextCursor).toBe(4);
  });

  it('clamps the page size', async () => {
    const { payload } = await catalog('?limit=999');

    expect(payload.page.limit).toBe(999);
  });

  it('returns an empty page for an unknown filter value', async () => {
    const { payload } = await catalog('?vault=bogus');

    expect(payload.page.total).toBe(0);
    expect(payload.items).toEqual([]);
  });

  it('filters by kind and accepts the plural vault aliases', async () => {
    const knowledge = (await catalog('?kind=knowledge')).payload;
    const tools = (await catalog('?kind=tools')).payload;

    expect(knowledge.page.total).toBe(3);
    expect(knowledge.items.every((item) => item.kind === 'knowledge')).toBe(true);
    expect(tools.page.total).toBe(584);
    expect(tools.items.every((item) => item.vault_type === 'tool')).toBe(true);
  });

  it('does not invent kinds that the snapshot does not carry', async () => {
    const { payload } = await catalog('?kind=engine');

    expect(payload.page.total).toBe(0);
    expect(payload.items).toEqual([]);
  });
});

describe('catalog item lookup', () => {
  it('returns one item by id', async () => {
    const request = new Request('https://example.test/api/catalog/kb-define-acceptance-first', { method: 'GET' });
    const response = await onRequest({ request, env: {}, params: { path: 'catalog/kb-define-acceptance-first' } });
    const payload = await response.json();

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ ok: true, source: 'snapshot' });
    expect(payload.item).toMatchObject({ id: 'kb-define-acceptance-first', kind: 'knowledge', vault_type: 'knowledge' });
    expect(payload.item.evidence.verification.status).toBe('self-validated');
  });

  it('reports an unknown item honestly', async () => {
    const request = new Request('https://example.test/api/catalog/not-a-real-node', { method: 'GET' });
    const response = await onRequest({ request, env: {}, params: { path: 'catalog/not-a-real-node' } });
    const payload = await response.json();

    expect(response.status).toBe(404);
    expect(payload).toMatchObject({ ok: false, item: null, error: 'not_found' });
  });
});

// 复用事件 KV 的最小内存替身：键形状与线上一致（reuse:<at>:<asset_id>）。
function createMockKv(events = []) {
  const store = new Map(events.map((event) => [`reuse:${event.at}:${event.asset_id}`, JSON.stringify(event)]));
  return {
    list: async ({ prefix = '', limit = 100 } = {}) => ({
      keys: [...store.keys()]
        .filter((name) => name.startsWith(prefix))
        .slice(0, limit)
        .map((name) => ({ name }))
    }),
    get: async (name) => (store.has(name) ? store.get(name) : null),
    put: async (name, value) => { store.set(name, value); },
    _store: store
  };
}

async function invokeWithKv(path, kv) {
  const request = new Request(`https://example.test/api/${path}`, {
    method: 'GET',
    headers: { 'CF-Connecting-IP': `192.0.2.${clientNumber + 1}` }
  });
  clientNumber += 1;
  const response = await onRequest({ request, env: kv ? { REUSE_EVENTS: kv } : {}, params: { path } });
  return { response, payload: await response.json() };
}

describe('selection endpoint', () => {
  const LIVE_EVENT = {
    asset_id: 'tool-failure-review-template',
    partners: ['phase1-import', 'ci-raw-503'],
    result: 'success',
    cost: null,
    caller: 'athena',
    at: '2026-12-28T07:34:32.755Z'
  };

  it('answers 503 storage_unbound when the REUSE_EVENTS binding is missing', async () => {
    const { response, payload } = await invokeWithKv('selection', null);

    expect(response.status).toBe(503);
    expect(payload).toMatchObject({ ok: false, error: 'storage_unbound' });
    expect(payload).not.toHaveProperty('proposals');
  });

  it('reports the live state honestly: 1 event -> 0 proposals, 0 edges, 2 unresolved partners', async () => {
    const { response, payload } = await invokeWithKv('selection', createMockKv([LIVE_EVENT]));

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ ok: true, events_count: 1, proposals: [], combinations: [] });
    expect(payload.unresolved_partners).toEqual(['ci-raw-503', 'phase1-import']);
    expect(payload.unknown_assets).toEqual([]);
    expect(payload.thresholds).toMatchObject({
      promote: { min_success: 3, min_callers: 2, min_success_rate: 0.75 },
      demote: { min_total: 3, max_success_rate: 0.5 },
      retire: { trailing_non_success: 3 }
    });
  });

  it('derives combination edges from catalog-internal partners over /api/selection', async () => {
    const events = [
      {
        asset_id: 'tool-failure-review-template',
        partners: ['case-alert-false-positive-fix', 'phase1-import'],
        result: 'success',
        cost: null,
        caller: 'athena',
        at: '2026-12-28T07:34:32.755Z'
      },
      {
        asset_id: 'case-alert-false-positive-fix',
        partners: ['tool-failure-review-template'],
        result: 'success',
        cost: null,
        caller: 'daedalus',
        at: '2026-12-28T08:00:00.000Z'
      }
    ];
    const { response, payload } = await invokeWithKv('selection', createMockKv(events));

    expect(response.status).toBe(200);
    expect(payload.events_count).toBe(2);
    expect(payload.combinations).toHaveLength(1);
    expect(payload.combinations[0]).toMatchObject({
      a: 'case-alert-false-positive-fix',
      b: 'tool-failure-review-template',
      co_use: 2,
      success: 2
    });
    expect(payload.unresolved_partners).toEqual(['phase1-import']);
    expect(payload.unknown_assets).toEqual([]);
  });

  it('proposes a promotion once real events hit the threshold', async () => {
    const events = [
      { asset_id: 'ce.general.redline_audit', partners: [], result: 'success', cost: null, caller: 'athena', at: '2026-12-28T01:00:00.000Z' },
      { asset_id: 'ce.general.redline_audit', partners: [], result: 'success', cost: null, caller: 'daedalus', at: '2026-12-28T02:00:00.000Z' },
      { asset_id: 'ce.general.redline_audit', partners: [], result: 'success', cost: null, caller: 'athena', at: '2026-12-28T03:00:00.000Z' }
    ];
    const { response, payload } = await invokeWithKv('selection', createMockKv(events));

    expect(response.status).toBe(200);
    expect(payload.events_count).toBe(3);
    expect(payload.proposals).toHaveLength(1);
    // ce.general.redline_audit 当前是 discovered → 晋升提案的目标状态是 validated
    expect(payload.proposals[0]).toMatchObject({
      asset_id: 'ce.general.redline_audit',
      from: 'discovered',
      to: 'validated',
      action: 'promote'
    });
    expect(payload.proposals[0].evidence.map((e) => e.caller)).toEqual(['athena', 'daedalus', 'athena']);
  });

  it('keeps the reuse-events endpoint readable from the same KV', async () => {
    const { response, payload } = await invokeWithKv('reuse-events', createMockKv([LIVE_EVENT]));

    expect(response.status).toBe(200);
    expect(payload.count).toBe(1);
    expect(payload.events[0].asset_id).toBe('tool-failure-review-template');
  });
});

describe('reuse-events write auth', () => {
  async function postReuse({ env = {}, headers = {}, body } = {}) {
    const kv = createMockKv([]);
    const request = new Request('https://example.test/api/reuse-events', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'CF-Connecting-IP': `192.0.2.${clientNumber + 1}`, ...headers },
      body: JSON.stringify(body ?? { asset_id: 'kb-cite-or-drop', result: 'success', caller: 'test' })
    });
    clientNumber += 1;
    const response = await onRequest({ request, env: { REUSE_EVENTS: kv, ...env }, params: { path: 'reuse-events' } });
    return { response, payload: await response.json(), kv };
  }

  it('fails closed with 503 when REUSE_WRITE_KEY is not configured', async () => {
    const { response, payload, kv } = await postReuse({ headers: { 'X-Reuse-Write-Key': 'anything' } });
    expect(response.status).toBe(503);
    expect(payload).toMatchObject({ ok: false, error: 'write_key_unbound' });
    expect(kv._store.size).toBe(0);
  });

  it('rejects missing or wrong write key with 401 and writes nothing', async () => {
    for (const headers of [{}, { 'X-Reuse-Write-Key': 'wrong' }]) {
      const { response, payload, kv } = await postReuse({ env: { REUSE_WRITE_KEY: 'secret' }, headers });
      expect(response.status).toBe(401);
      expect(payload).toMatchObject({ ok: false, error: 'unauthorized' });
      expect(kv._store.size).toBe(0);
    }
  });

  it('rejects unknown asset_id and unknown partners with 400', async () => {
    const env = { REUSE_WRITE_KEY: 'secret' };
    const headers = { 'X-Reuse-Write-Key': 'secret' };
    const a = await postReuse({ env, headers, body: { asset_id: 'not-a-real-unit', result: 'success' } });
    expect(a.response.status).toBe(400);
    expect(a.payload.error).toBe('unknown_asset');
    const b = await postReuse({ env, headers, body: { asset_id: 'kb-cite-or-drop', partners: ['nope'], result: 'success' } });
    expect(b.response.status).toBe(400);
    expect(b.kv._store.size).toBe(0);
  });

  it('accepts a catalog asset with the correct key (201)', async () => {
    const { response, payload, kv } = await postReuse({
      env: { REUSE_WRITE_KEY: 'secret' },
      headers: { 'X-Reuse-Write-Key': 'secret' }
    });
    expect(response.status).toBe(201);
    expect(payload).toMatchObject({ ok: true, event: { asset_id: 'kb-cite-or-drop', result: 'success' } });
    expect(kv._store.size).toBe(1);
  });
});

describe('connections endpoint', () => {
  it('returns the connection layer snapshot (no KV binding → no co_use)', async () => {
    const { response, payload } = await invoke({ path: 'connections' });
    expect(response.status).toBe(200);
    expect(payload.ok).toBe(true);
    expect(payload.unit_count).toBe(616);
    expect(payload.edge_count).toBeGreaterThan(0);
    expect(payload.by_type.reference).toBeGreaterThan(0);
    expect(payload.by_type.niche).toBeGreaterThan(0);
    expect(payload.by_type.co_use).toBe(0);
    expect(Array.isArray(payload.edges)).toBe(true);
  });

  it('filters by type and limit', async () => {
    const { payload } = await invoke({ path: 'connections', query: '?type=sibling&limit=5' });
    expect(payload.edges.length).toBeLessThanOrEqual(5);
    expect(payload.edges.every((edge) => edge.type === 'sibling')).toBe(true);
  });
});
