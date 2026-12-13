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
    expect(payload.endpoints).toEqual(['/api/health', '/api/vaults', '/api/vaults/:id', '/api/search']);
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
    expect(payload.source).toBe('fallback');
    expect(payload.stats).toMatchObject({ knowledge: 3, tools: 3, cases: 3, total: 9 });
    expect(payload.vaults.knowledge).toHaveLength(3);
  });

  it('returns a single node by id and reports a miss honestly', async () => {
    const found = await invoke({ path: 'vaults/kb-define-acceptance-first' });
    expect(found.payload).toMatchObject({ ok: true, source: 'fallback' });
    expect(found.payload.node.id).toBe('kb-define-acceptance-first');

    const missing = await invoke({ path: 'vaults/does-not-exist' });
    expect(missing.payload).toMatchObject({ ok: false, source: 'fallback', node: null });
  });
});

describe('search honesty', () => {
  async function search(query, ip) {
    const request = new Request(`https://example.test/api/search?q=${encodeURIComponent(query)}`, {
      method: 'GET',
      headers: { 'CF-Connecting-IP': ip }
    });
    const response = await onRequest({ request, env: {}, params: { path: 'search' } });
    return { response, payload: await response.json() };
  }

  it('returns no results instead of padding unrelated nodes when nothing matches', async () => {
    const { response, payload } = await search('zzzzqqqq', '192.0.2.240');

    expect(response.status).toBe(200);
    expect(payload.source).toBe('fallback');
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
});
