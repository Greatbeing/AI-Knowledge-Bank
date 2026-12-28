import { describe, expect, it } from 'vitest';
import { SELECTION_THRESHOLDS, evaluateSelection, deriveCombinations } from '../lib/selection.mjs';

function unit(id, state) {
  return { id, lifecycle: { state } };
}

function ev(asset_id, result, caller, at, partners = []) {
  return { asset_id, result, caller, at, partners };
}

describe('selection thresholds', () => {
  it('exports the documented thresholds', () => {
    expect(SELECTION_THRESHOLDS).toEqual({
      promote: { min_success: 3, min_callers: 2, min_success_rate: 0.75 },
      demote: { min_total: 3, max_success_rate: 0.5 },
      retire: { trailing_non_success: 3 }
    });
  });

  it('accepts threshold overrides through opts', () => {
    const units = [unit('a', 'discovered')];
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T02:00:00.000Z')
    ];

    expect(evaluateSelection(units, events).proposals).toHaveLength(0);

    const relaxed = evaluateSelection(units, events, { promote: { min_success: 2 } });
    expect(relaxed.proposals).toHaveLength(1);
    expect(relaxed.proposals[0].action).toBe('promote');
    expect(relaxed.thresholds.promote.min_success).toBe(2);
    expect(relaxed.thresholds.demote).toEqual(SELECTION_THRESHOLDS.demote);
  });
});

describe('selection rules', () => {
  it('promotes discovered → validated once it hits the threshold', () => {
    const units = [unit('a', 'discovered')];
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T02:00:00.000Z'),
      ev('a', 'success', 'c1', '2026-12-28T03:00:00.000Z')
    ];
    const report = evaluateSelection(units, events);

    expect(report.proposals).toHaveLength(1);
    expect(report.proposals[0]).toMatchObject({
      asset_id: 'a',
      from: 'discovered',
      to: 'validated',
      action: 'promote'
    });
    expect(report.proposals[0].reason).toContain('success 3/3');
    expect(report.proposals[0].reason).toContain('callers 2');
  });

  it('promotes verified → validated as well', () => {
    const units = [unit('a', 'verified')];
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'success', 'c1', '2026-12-28T02:00:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T03:00:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T04:00:00.000Z')
    ];
    expect(evaluateSelection(units, events).proposals[0]).toMatchObject({
      action: 'promote', from: 'verified', to: 'validated'
    });
  });

  it('does not promote when one success short', () => {
    const units = [unit('a', 'discovered')];
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T02:00:00.000Z')
    ];

    const report = evaluateSelection(units, events);
    expect(report.proposals).toEqual([]);
    expect(report.events_count).toBe(2);
  });

  it('does not promote when the success rate is below 75%', () => {
    const units = [unit('a', 'discovered')];
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T02:00:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T03:00:00.000Z'),
      ev('a', 'fail', 'c2', '2026-12-28T04:00:00.000Z'),
      ev('a', 'abandoned', 'c1', '2026-12-28T05:00:00.000Z')
    ];
    // 3/5 = 0.6，success 和 callers 都够，成功率不够 → 不晋升也不降级（0.6 >= 0.5）
    expect(evaluateSelection(units, events).proposals).toEqual([]);
  });

  it('does not promote when only one distinct caller is recorded', () => {
    const units = [unit('a', 'discovered')];
    const events = [
      ev('a', 'success', 'solo', '2026-12-28T01:00:00.000Z'),
      ev('a', 'success', 'solo', '2026-12-28T02:00:00.000Z'),
      ev('a', 'success', 'solo', '2026-12-28T03:00:00.000Z')
    ];

    expect(evaluateSelection(units, events).proposals).toEqual([]);
  });

  it('demotes a validated unit whose success rate falls under 0.5', () => {
    const units = [unit('a', 'validated')];
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'fail', 'c1', '2026-12-28T02:00:00.000Z'),
      ev('a', 'abandoned', 'c2', '2026-12-28T03:00:00.000Z')
    ];
    const report = evaluateSelection(units, events);

    expect(report.proposals).toHaveLength(1);
    expect(report.proposals[0]).toMatchObject({ asset_id: 'a', from: 'validated', to: 'deprecated', action: 'demote' });
    expect(report.proposals[0].reason).toContain('total 3');
  });

  it('does not demote below the evidence count (fewer than 3 events)', () => {
    const units = [unit('a', 'validated')];
    const events = [
      ev('a', 'fail', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'fail', 'c2', '2026-12-28T02:00:00.000Z')
    ];
    expect(evaluateSelection(units, events).proposals).toEqual([]);
  });

  it('retires a deprecated unit after three consecutive non-success results at the tail', () => {
    const units = [unit('a', 'deprecated')];
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'fail', 'c1', '2026-12-28T02:00:00.000Z'),
      ev('a', 'abandoned', 'c2', '2026-12-28T03:00:00.000Z'),
      ev('a', 'fail', 'c2', '2026-12-28T04:00:00.000Z')
    ];
    const report = evaluateSelection(units, events);

    expect(report.proposals).toHaveLength(1);
    expect(report.proposals[0]).toMatchObject({ asset_id: 'a', from: 'deprecated', to: 'retired', action: 'retire' });
  });

  it('does not retire when the failures are not consecutive at the tail', () => {
    const units = [unit('a', 'deprecated')];
    const events = [
      ev('a', 'fail', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'fail', 'c1', '2026-12-28T02:00:00.000Z'),
      ev('a', 'fail', 'c2', '2026-12-28T03:00:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T04:00:00.000Z')
    ];
    expect(evaluateSelection(units, events).proposals).toEqual([]);
  });

  it('never proposes for retired or unknown states', () => {
    const units = [unit('a', 'retired'), unit('b', 'candidate'), unit('c', 'validated')];
    const events = [
      ev('a', 'fail', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'fail', 'c2', '2026-12-28T02:00:00.000Z'),
      ev('a', 'fail', 'c3', '2026-12-28T03:00:00.000Z'),
      ev('b', 'success', 'c1', '2026-12-28T04:00:00.000Z'),
      ev('b', 'success', 'c2', '2026-12-28T05:00:00.000Z'),
      ev('b', 'success', 'c2', '2026-12-28T06:00:00.000Z')
    ];
    expect(evaluateSelection(units, events).proposals).toEqual([]);
  });

  it('demote wins over promote for a verified unit whose results went bad', () => {
    const units = [unit('a', 'verified')];
    const events = [
      ev('a', 'fail', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'fail', 'c2', '2026-12-28T02:00:00.000Z'),
      ev('a', 'abandoned', 'c2', '2026-12-28T03:00:00.000Z')
    ];
    // retired 跳过 → retire → demote → promote：这里是 demote
    expect(evaluateSelection(units, events).proposals.map((p) => p.action)).toEqual(['demote']);
  });

  it('returns no proposals when there are no events at all', () => {
    const units = [unit('a', 'discovered'), unit('b', 'validated'), unit('c', 'deprecated')];
    const report = evaluateSelection(units, []);

    expect(report.events_count).toBe(0);
    expect(report.proposals).toEqual([]);
    expect(report.combinations).toEqual([]);
    expect(report.unresolved_partners).toEqual([]);
    expect(report.unknown_assets).toEqual([]);
  });

  it('reports unknown assets instead of proposing for them', () => {
    const units = [unit('a', 'discovered')];
    const events = [
      ev('ghost', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('ghost', 'success', 'c2', '2026-12-28T02:00:00.000Z'),
      ev('ghost', 'success', 'c2', '2026-12-28T03:00:00.000Z')
    ];
    const report = evaluateSelection(units, events);

    expect(report.proposals).toEqual([]);
    expect(report.unknown_assets).toEqual(['ghost']);
    expect(report.events_count).toBe(3);
  });

  it('keeps proposal evidence sorted by at ascending even when input is shuffled', () => {
    const units = [unit('a', 'discovered')];
    const events = [
      ev('a', 'success', 'c2', '2026-12-28T03:00:00.000Z'),
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T02:00:00.000Z')
    ];
    const evidence = evaluateSelection(units, events).proposals[0].evidence;

    expect(evidence.map((e) => e.at)).toEqual([
      '2026-12-28T01:00:00.000Z',
      '2026-12-28T02:00:00.000Z',
      '2026-12-28T03:00:00.000Z'
    ]);
    expect(evidence[0]).toEqual({
      at: '2026-12-28T01:00:00.000Z',
      result: 'success',
      caller: 'c1'
    });
  });

  it('only carries the events of the asset the proposal is about', () => {
    const units = [unit('a', 'discovered'), unit('b', 'validated')];
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('b', 'fail', 'c9', '2026-12-28T01:30:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T02:00:00.000Z'),
      ev('a', 'success', 'c1', '2026-12-28T03:00:00.000Z')
    ];
    const proposals = evaluateSelection(units, events).proposals;

    const promote = proposals.find((p) => p.action === 'promote');
    expect(promote.asset_id).toBe('a');
    expect(promote.evidence).toHaveLength(3);
    expect(promote.evidence.every((e) => e.caller !== 'c9')).toBe(true);
  });
});

describe('combination edges', () => {
  it('only creates an edge when both ends are catalog units and normalises a < b', () => {
    const unitIds = new Set(['kb-alpha', 'kb-zeta']);
    const events = [
      ev('kb-zeta', 'success', 'c1', '2026-12-28T01:00:00.000Z', ['kb-alpha']),
      ev('kb-alpha', 'fail', 'c2', '2026-12-28T02:00:00.000Z', ['kb-zeta'])
    ];
    const { combinations, unresolved_partners } = deriveCombinations(events, unitIds);

    expect(combinations).toEqual([
      {
        a: 'kb-alpha',
        b: 'kb-zeta',
        co_use: 2,
        success: 1,
        fail: 1,
        abandoned: 0,
        last_at: '2026-12-28T02:00:00.000Z'
      }
    ]);
    expect(unresolved_partners).toEqual([]);
  });

  it('collects free-form partner tags into unresolved_partners instead of edges', () => {
    const unitIds = new Set(['tool-failure-review-template']);
    const events = [
      ev('tool-failure-review-template', 'success', 'athena', '2026-12-28T07:34:32.755Z', ['phase1-import', 'ci-raw-503'])
    ];
    const { combinations, unresolved_partners } = deriveCombinations(events, unitIds);

    expect(combinations).toEqual([]);
    expect(unresolved_partners).toEqual(['ci-raw-503', 'phase1-import']);
  });

  it('drops self-pairs and keeps edges only between catalog units', () => {
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z', ['a']),
      ev('a', 'success', 'c1', '2026-12-28T02:00:00.000Z', ['b', 'outside'])
    ];
    const { combinations, unresolved_partners } = deriveCombinations(events, ['a', 'b']);

    expect(combinations).toHaveLength(1);
    expect(combinations[0]).toMatchObject({ a: 'a', b: 'b', co_use: 1, success: 1 });
    expect(unresolved_partners).toEqual(['outside']);
  });

  it('sorts by co_use descending, then a, then b', () => {
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z', ['b']),
      ev('a', 'success', 'c1', '2026-12-28T02:00:00.000Z', ['c']),
      ev('c', 'success', 'c1', '2026-12-28T03:00:00.000Z', ['a']),
      ev('a', 'abandoned', 'c2', '2026-12-28T04:00:00.000Z', ['d'])
    ];
    const { combinations } = deriveCombinations(events, ['a', 'b', 'c', 'd']);

    expect(combinations.map((c) => `${c.a}+${c.b}:${c.co_use}`)).toEqual([
      'a+c:2',
      'a+b:1',
      'a+d:1'
    ]);
    expect(combinations[0]).toMatchObject({ success: 2, fail: 0, abandoned: 0 });
    expect(combinations[2]).toMatchObject({ abandoned: 1 });
  });

  it('is wired into evaluateSelection: two catalog units sharing an event give one edge', () => {
    const units = [unit('unit-a', 'verified'), unit('unit-b', 'verified')];
    const events = [ev('unit-a', 'success', 'c1', '2026-01-01T00:00:00.000Z', ['unit-b'])];
    const report = evaluateSelection(units, events);

    expect(report.combinations).toHaveLength(1);
    expect(report.combinations[0]).toMatchObject({
      a: 'unit-a',
      b: 'unit-b',
      co_use: 1,
      success: 1,
      fail: 0,
      abandoned: 0
    });
    expect(report.unresolved_partners).toEqual([]);
    expect(report.unknown_assets).toEqual([]);
  });

  it('keeps catalog-internal edges while unresolved only holds non-catalog partners', () => {
    const units = [unit('unit-a', 'verified'), unit('unit-b', 'verified')];
    const events = [
      ev('unit-a', 'success', 'c1', '2026-01-01T00:00:00.000Z', ['unit-b', 'phase1-import']),
      ev('unit-b', 'success', 'c2', '2026-01-01T01:00:00.000Z', ['unit-a'])
    ];
    const report = evaluateSelection(units, events);

    expect(report.combinations).toHaveLength(1);
    expect(report.combinations[0]).toMatchObject({ a: 'unit-a', b: 'unit-b', co_use: 2 });
    expect(report.unresolved_partners).toEqual(['phase1-import']);
  });

  it('is wired into evaluateSelection with an empty catalog', () => {
    const report = evaluateSelection([], [ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z', ['b'])]);

    expect(report.combinations).toEqual([]);
    expect(report.unresolved_partners).toEqual(['b']);
    expect(report.unknown_assets).toEqual(['a']);
  });
});
