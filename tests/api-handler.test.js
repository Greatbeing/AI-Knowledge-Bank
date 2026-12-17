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
      '/api/reuse-events'
    ]);
    expect(payload.catalog).toMatchObject({ unit_version: '1.0', records: 35 });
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
    expect(payload.stats).toMatchObject({ knowledge: 3, tools: 29, cases: 3, total: 35 });
    expect(payload.vaults.knowledge).toHaveLength(3);
    expect(payload.vaults.tools).toHaveLength(29);
    expect(payload.notice).toMatchObject({ level: 'snapshot' });
    expect(payload.notice.counts).toMatchObject({ total: 35, verified: 22, unverified: 4, self_validated: 9 });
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

  it('keeps an empty browse query consistent across locales', async () => {
    const { payload } = await search('', '192.0.2.243', 'en');

    expect(payload.results.knowledge).toHaveLength(3);
    expect(payload.results.tools).toHaveLength(3);
    expect(payload.results.cases).toHaveLength(3);
    expect(payload.localeFallback).toBe(true);
  });

  it('falls back to the full snapshot when a locale has no records', async () => {
    const { payload } = await search('模型', '192.0.2.244', 'en');

    expect(payload.locale).toBe('en');
    expect(payload.localeFallback).toBe(true);
    expect(payload.results.knowledge.length).toBeGreaterThan(0);
  });

  it('does not invent English matches for Chinese-only content', async () => {
    const { payload } = await search('model', '192.0.2.245', 'en');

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
    expect(payload.page).toMatchObject({ limit: 2, cursor: 0, total: 35, nextCursor: 2 });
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
    const { payload } = await catalog('?vault=tools&q=Prompt');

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

    expect(payload.page.limit).toBe(50);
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
    expect(tools.page.total).toBe(3);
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
