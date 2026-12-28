import { describe, it, expect } from 'vitest';
import { buildEvent, summarizeEvents, parseArgs, RESULTS, run } from '../scripts/reuse-event.mjs';

describe('reuse-event client', () => {
  it('buildEvent requires asset_id and a valid result', () => {
    expect(() => buildEvent({ result: 'success' })).toThrow(/asset_id/);
    expect(() => buildEvent({ asset_id: 'x', result: 'nope' })).toThrow(/result/);
    expect(RESULTS).toEqual(['success', 'fail', 'abandoned']);
  });

  it('buildEvent normalizes partners and cost', () => {
    expect(buildEvent({ asset_id: 'kb-cite-or-drop', result: 'success', partners: 'a, b ,', caller: 'alma' }))
      .toEqual({ asset_id: 'kb-cite-or-drop', partners: ['a', 'b'], result: 'success', cost: null, caller: 'alma' });
    expect(buildEvent({ asset_id: 'x', result: 'fail', partners: ['p'], cost: '0.02' }).cost).toBe(0.02);
    expect(() => buildEvent({ asset_id: 'x', result: 'fail', cost: 'abc' })).toThrow(/cost/);
  });

  it('summarizeEvents counts by asset and result', () => {
    const rows = summarizeEvents([
      { asset_id: 'a', result: 'success' },
      { asset_id: 'a', result: 'fail' },
      { asset_id: 'b', result: 'success' },
      { asset_id: 'a', result: 'abandoned' },
      { asset_id: 'b', result: 'success' }
    ]);
    expect(rows).toEqual([
      { asset_id: 'a', total: 3, success: 1, fail: 1, abandoned: 1 },
      { asset_id: 'b', total: 2, success: 2, fail: 0, abandoned: 0 }
    ]);
  });

  it('parseArgs reads flags and values', () => {
    expect(parseArgs(['--asset', 'x', '--result', 'success', '--summary']))
      .toEqual({ _: [], asset: 'x', result: 'success', summary: true });
  });

  it('run maps the --asset flag onto the asset_id wire field', async () => {
    const posted = [];
    const fetchImpl = async (url, init) => {
      posted.push({ url, init });
      return { ok: true, json: async () => ({ ok: true }) };
    };
    process.env.REUSE_WRITE_KEY = 'test-key';
    const code = await run(['--asset', 'tool-failure-review-template', '--result', 'success', '--caller', 'athena'], fetchImpl);
    expect(posted[0].init.headers['X-Reuse-Write-Key']).toBe('test-key');
    expect(code).toBe(0);
    const body = JSON.parse(posted[0].init.body);
    expect(body.asset_id).toBe('tool-failure-review-template');
    expect(body.result).toBe('success');
    expect(body.caller).toBe('athena');
  });

  it('run refuses to post without REUSE_WRITE_KEY', async () => {
    delete process.env.REUSE_WRITE_KEY;
    let called = false;
    const fetchImpl = async () => { called = true; return { ok: true, json: async () => ({ ok: true }) }; };
    const code = await run(['--asset', 'kb-cite-or-drop', '--result', 'success'], fetchImpl);
    expect(code).toBe(1);
    expect(called).toBe(false);
  });
});
