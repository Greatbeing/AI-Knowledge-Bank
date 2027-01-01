import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  HALF_LIFE_DAYS,
  METRICS_ASSUMPTIONS,
  resolveAssumptions,
  evaluateMetrics
} from '../lib/metrics.mjs';
import { onRequest } from '../functions/api/[[path]].js';

function unit(id, state = 'validated') {
  return { id, lifecycle: { state } };
}

function ev(asset_id, result, caller, at, partners = []) {
  return { asset_id, result, caller, at, partners };
}

/** 35 条目录单元的正向对照：34 条占位 + 真实事件里的那条单元。 */
function liveUnits() {
  const rest = Array.from({ length: 34 }, (_, index) => unit(`u-${String(index + 1).padStart(2, '0')}`));
  return [...rest, unit('tool-failure-review-template')];
}

const LIVE_EVENT = ev(
  'tool-failure-review-template',
  'success',
  'athena',
  '2026-12-28T07:34:32.755Z',
  ['phase1-import', 'ci-raw-503']
);

const IMPORTED_LIVE_EVENT = ev(
  'skill-anthropic-pptx',
  'success',
  'athena',
  '2026-12-29T10:44:44.195Z'
);

/** 616 条目录单元：35 条自有 + 581 条外部导入（含真实事件里的 skill-anthropic-pptx）。 */
function fullUnits() {
  const imported = Array.from({ length: 580 }, (_, index) => unit(`skill-test-${String(index + 1).padStart(3, '0')}`));
  return [...liveUnits(), ...imported, unit('skill-anthropic-pptx')];
}

const MS_PER_DAY = 86400000;

function minusDays(iso, days) {
  return new Date(Date.parse(iso) - days * MS_PER_DAY).toISOString();
}

function round4(value) {
  return Number(value.toFixed(4));
}

/* -------------------------------------------------------------------------- */
/*  assumptions                                                               */
/* -------------------------------------------------------------------------- */

describe('metrics assumptions', () => {
  it('exports the documented half-life assumption', () => {
    expect(HALF_LIFE_DAYS).toBe(90);
    expect(METRICS_ASSUMPTIONS).toEqual({ half_life_days: HALF_LIFE_DAYS });
  });

  it('accepts half_life_days overrides through opts or opts.assumptions', () => {
    expect(resolveAssumptions()).toEqual({ half_life_days: 90 });
    expect(resolveAssumptions({ half_life_days: 30 })).toEqual({ half_life_days: 30 });
    expect(resolveAssumptions({ assumptions: { half_life_days: 45 } })).toEqual({ half_life_days: 45 });
    expect(resolveAssumptions({ assumptions: { half_life_days: 45 }, half_life_days: 10 })).toEqual({ half_life_days: 45 });
  });

  it('falls back to HALF_LIFE_DAYS for non-positive or non-numeric overrides', () => {
    expect(resolveAssumptions({ half_life_days: 0 })).toEqual({ half_life_days: 90 });
    expect(resolveAssumptions({ half_life_days: -5 })).toEqual({ half_life_days: 90 });
    expect(resolveAssumptions({ half_life_days: 'not-a-number' })).toEqual({ half_life_days: 90 });
    expect(resolveAssumptions({ assumptions: { half_life_days: 0 } })).toEqual({ half_life_days: 90 });
  });
});

/* -------------------------------------------------------------------------- */
/*  empty data — field-by-field                                               */
/* -------------------------------------------------------------------------- */

describe('evaluateMetrics with empty data', () => {
  it('returns zeroed and explicitly empty fields when there are no units and no events', () => {
    const report = evaluateMetrics([], []);

    expect(report.assumptions).toEqual({ half_life_days: 90 });
    expect(report.events_count).toBe(0);
    expect(report.units_total).toBe(0);
    expect(report.unknown_assets).toEqual([]);
    expect(report.reuse.used_assets).toBe(0);
    expect(report.reuse.coverage).toBe(0);
    expect(report.reuse.events_per_unit).toBe(0);
    expect(report.reuse.success).toBe(0);
    expect(report.reuse.fail).toBe(0);
    expect(report.reuse.abandoned).toBe(0);
    expect(report.reuse.success_rate).toBeNull();
    expect(report.reuse.callers).toBe(0);
    expect(report.reuse.by_asset).toEqual([]);
    expect(report.combination_gain).toBeNull();
    expect(report.half_life).toBeNull();
  });

  it('returns zeroed fields for 35 catalog units with 0 events', () => {
    const report = evaluateMetrics(liveUnits(), []);

    expect(report.assumptions).toEqual({ half_life_days: 90 });
    expect(report.events_count).toBe(0);
    expect(report.units_total).toBe(35);
    expect(report.unknown_assets).toEqual([]);
    expect(report.reuse.used_assets).toBe(0);
    expect(report.reuse.coverage).toBe(0);
    expect(report.reuse.events_per_unit).toBe(0);
    expect(report.reuse.success).toBe(0);
    expect(report.reuse.fail).toBe(0);
    expect(report.reuse.abandoned).toBe(0);
    expect(report.reuse.success_rate).toBeNull();
    expect(report.reuse.callers).toBe(0);
    expect(report.reuse.by_asset).toEqual([]);
    expect(report.combination_gain).toBeNull();
    expect(report.half_life).toBeNull();
  });
});

/* -------------------------------------------------------------------------- */
/*  positive control — the one real reuse event                               */
/* -------------------------------------------------------------------------- */

describe('evaluateMetrics with the live success event (positive control)', () => {
  const report = evaluateMetrics(liveUnits(), [LIVE_EVENT]);

  it('reports the catalog size, event count and no unknown assets', () => {
    expect(report.assumptions).toEqual({ half_life_days: 90 });
    expect(report.events_count).toBe(1);
    expect(report.units_total).toBe(35);
    expect(report.unknown_assets).toEqual([]);
  });

  it('reports a 1/35 reuse coverage with per-asset counts', () => {
    expect(report.reuse.used_assets).toBe(1);
    expect(report.reuse.coverage).toBe(round4(1 / 35));
    expect(report.reuse.coverage).toBe(0.0286);
    expect(report.reuse.events_per_unit).toBe(round4(1 / 35));
    expect(report.reuse.success).toBe(1);
    expect(report.reuse.fail).toBe(0);
    expect(report.reuse.abandoned).toBe(0);
    expect(report.reuse.success_rate).toBe(1);
    expect(report.reuse.callers).toBe(1);
    expect(report.reuse.by_asset).toEqual([
      { asset_id: 'tool-failure-review-template', total: 1, success: 1, fail: 0, abandoned: 0 }
    ]);
  });

  it('keeps combination_gain null because both partner tags are outside the catalog', () => {
    expect(report.combination_gain).toBeNull();
  });

  it('anchors half_life at the live event with full weight', () => {
    expect(report.half_life).toEqual({
      assumption_days: 90,
      as_of: '2026-12-28T07:34:32.755Z',
      measured_days: null,
      decayed_events: 1,
      decayed_success: 1,
      assets: [
        {
          asset_id: 'tool-failure-review-template',
          events: 1,
          success: 1,
          last_at: '2026-12-28T07:34:32.755Z',
          age_days: 0,
          weight: 1,
          decayed_events: 1,
          decayed_success: 1
        }
      ]
    });
  });
});

/* -------------------------------------------------------------------------- */
/*  source buckets — self 35 / imported 581                                   */
/* -------------------------------------------------------------------------- */

describe('evaluateMetrics source buckets', () => {
  const report = evaluateMetrics(fullUnits(), [LIVE_EVENT, IMPORTED_LIVE_EVENT], { now: '2027-01-01T00:40:00.000Z' });

  it('keeps the top-level report over all 616 units and 2 events', () => {
    expect(report.units_total).toBe(616);
    expect(report.events_count).toBe(2);
    expect(report.reuse.used_assets).toBe(2);
    expect(report.reuse.coverage).toBe(round4(2 / 616));
    expect(report.reuse.coverage).toBe(0.0032);
  });

  it('splits the catalog into 35 self units and 581 imported units', () => {
    expect(report.buckets.self.units_total).toBe(35);
    expect(report.buckets.imported.units_total).toBe(581);
    expect(report.buckets.self.units_total + report.buckets.imported.units_total).toBe(report.units_total);
    expect(report.buckets.self.events_count).toBe(1);
    expect(report.buckets.imported.events_count).toBe(1);
    expect(report.buckets.self.events_count + report.buckets.imported.events_count).toBe(report.events_count);
  });

  it('gives every bucket the same shape as the top-level report', () => {
    const topKeys = Object.keys(report).filter((key) => key !== 'buckets').sort();
    expect(Object.keys(report.buckets.self).sort()).toEqual(topKeys);
    expect(Object.keys(report.buckets.imported).sort()).toEqual(topKeys);
  });

  it('reports self 1 event as 1/35 coverage and imported 1 event as 1/581 coverage', () => {
    expect(report.buckets.self.reuse.used_assets).toBe(1);
    expect(report.buckets.self.reuse.coverage).toBe(round4(1 / 35));
    expect(report.buckets.self.reuse.coverage).toBe(0.0286);
    expect(report.buckets.self.reuse.events_per_unit).toBe(round4(1 / 35));
    expect(report.buckets.imported.reuse.used_assets).toBe(1);
    expect(report.buckets.imported.reuse.coverage).toBe(round4(1 / 581));
    expect(report.buckets.imported.reuse.coverage).toBe(0.0017);
    expect(report.buckets.imported.reuse.events_per_unit).toBe(round4(1 / 581));
    expect(report.buckets.self.unknown_assets).toEqual([]);
    expect(report.buckets.imported.unknown_assets).toEqual([]);
  });

  it('computes combination gain and half-life inside each bucket', () => {
    expect(report.buckets.self.combination_gain).toBeNull();
    expect(report.buckets.imported.combination_gain).toBeNull();
    expect(report.buckets.self.half_life.assumption_days).toBe(90);
    expect(report.buckets.imported.half_life.assumption_days).toBe(90);
    expect(report.buckets.self.half_life.decayed_events).toBeGreaterThan(0);
    expect(report.buckets.imported.half_life.decayed_events).toBeGreaterThan(0);
  });
});

/* -------------------------------------------------------------------------- */
/*  reuse rate                                                                */
/* -------------------------------------------------------------------------- */

describe('reuse rate', () => {
  it('just meets: one success event makes a catalog unit count as reused', () => {
    const report = evaluateMetrics([unit('a'), unit('b')], [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z')
    ]);

    expect(report.reuse.used_assets).toBe(1);
    expect(report.reuse.coverage).toBe(0.5);
    expect(report.reuse.success).toBe(1);
    expect(report.reuse.success_rate).toBe(1);
  });

  it('just misses: fail and abandoned events alone do not count as reused', () => {
    const report = evaluateMetrics([unit('a'), unit('b')], [
      ev('a', 'fail', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'abandoned', 'c1', '2026-12-28T02:00:00.000Z')
    ]);

    expect(report.events_count).toBe(2);
    expect(report.reuse.used_assets).toBe(0);
    expect(report.reuse.coverage).toBe(0);
    expect(report.reuse.success).toBe(0);
    expect(report.reuse.fail).toBe(1);
    expect(report.reuse.abandoned).toBe(1);
    expect(report.reuse.success_rate).toBe(0);
  });

  it('aggregates success/fail/abandoned, callers, events_per_unit and by_asset', () => {
    const at = '2026-12-28T01:00:00.000Z';
    const report = evaluateMetrics(
      [unit('a'), unit('b'), unit('c'), unit('d')],
      [
        ev('a', 'success', 'c1', at),
        ev('a', 'success', 'c2', at),
        ev('b', 'fail', 'c1', at),
        ev('b', 'abandoned', 'c2', at),
        ev('ghost', 'success', 'c3', at)
      ]
    );

    expect(report.events_count).toBe(5);
    expect(report.units_total).toBe(4);
    expect(report.unknown_assets).toEqual(['ghost']);
    expect(report.reuse.used_assets).toBe(1);
    expect(report.reuse.coverage).toBe(0.25);
    expect(report.reuse.events_per_unit).toBe(1.25);
    expect(report.reuse.success).toBe(3);
    expect(report.reuse.fail).toBe(1);
    expect(report.reuse.abandoned).toBe(1);
    expect(report.reuse.success_rate).toBe(0.6);
    expect(report.reuse.callers).toBe(3);
    expect(report.reuse.by_asset).toEqual([
      { asset_id: 'a', total: 2, success: 2, fail: 0, abandoned: 0 },
      { asset_id: 'b', total: 2, success: 0, fail: 1, abandoned: 1 },
      { asset_id: 'ghost', total: 1, success: 1, fail: 0, abandoned: 0 }
    ]);
    expect(report.combination_gain).toBeNull();
  });

  it('reports unknown assets once, sorted, and never counts them among used_assets', () => {
    const report = evaluateMetrics([unit('a'), unit('b')], [
      ev('ghost', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('ghost', 'success', 'c2', '2026-12-28T02:00:00.000Z'),
      ev('zeta', 'fail', 'c3', '2026-12-28T03:00:00.000Z'),
      ev('a', 'fail', 'c4', '2026-12-28T04:00:00.000Z')
    ]);

    expect(report.events_count).toBe(4);
    expect(report.units_total).toBe(2);
    expect(report.unknown_assets).toEqual(['ghost', 'zeta']);
    expect(report.reuse.used_assets).toBe(0);
    expect(report.reuse.coverage).toBe(0);
    expect(report.reuse.events_per_unit).toBe(2);
    expect(report.reuse.success).toBe(2);
    expect(report.reuse.fail).toBe(2);
    expect(report.reuse.success_rate).toBe(0.5);
    expect(report.reuse.by_asset).toEqual([
      { asset_id: 'ghost', total: 2, success: 2, fail: 0, abandoned: 0 },
      { asset_id: 'a', total: 1, success: 0, fail: 1, abandoned: 0 },
      { asset_id: 'zeta', total: 1, success: 0, fail: 1, abandoned: 0 }
    ]);
  });

  it('counts duplicate events individually (no implicit deduplication)', () => {
    const duplicate = ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z', ['b']);
    const report = evaluateMetrics([unit('a'), unit('b'), unit('c')], [
      duplicate,
      { ...duplicate },
      ev('c', 'fail', 'c2', '2026-12-28T02:00:00.000Z')
    ]);

    expect(report.events_count).toBe(3);
    expect(report.reuse.used_assets).toBe(1);
    expect(report.reuse.success).toBe(2);
    expect(report.reuse.fail).toBe(1);
    expect(report.reuse.callers).toBe(2);
    expect(report.reuse.by_asset).toEqual([
      { asset_id: 'a', total: 2, success: 2, fail: 0, abandoned: 0 },
      { asset_id: 'c', total: 1, success: 0, fail: 1, abandoned: 0 }
    ]);
    expect(report.reuse.success_rate).toBe(round4(2 / 3));
    // 重复事件同样进入组合统计：co_use 2、success 2
    expect(report.combination_gain).toMatchObject({
      combined_events: 2,
      solo_events: 1,
      combined_success_rate: 1,
      solo_success_rate: 0,
      gain: 1
    });
    expect(report.combination_gain.pairs[0]).toMatchObject({
      a: 'a',
      b: 'b',
      co_use: 2,
      success: 2,
      success_rate: 1
    });
  });

  it('counts distinct non-empty callers only', () => {
    const at = '2026-12-28T01:00:00.000Z';
    const report = evaluateMetrics([unit('a')], [
      ev('a', 'success', 'c1', at),
      ev('a', 'fail', 'c1', at),
      ev('a', 'success', 'c2', at),
      ev('a', 'success', null, at),
      ev('a', 'success', '', at)
    ]);

    expect(report.events_count).toBe(5);
    expect(report.reuse.callers).toBe(2);
    expect(report.reuse.success).toBe(4);
    expect(report.reuse.fail).toBe(1);
  });
});

/* -------------------------------------------------------------------------- */
/*  combination gain                                                          */
/* -------------------------------------------------------------------------- */

describe('combination gain', () => {
  it('just meets: one combined event plus one solo event is enough to compute a gain', () => {
    const report = evaluateMetrics([unit('a'), unit('b'), unit('c')], [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z', ['b']),
      ev('c', 'fail', 'c2', '2026-12-28T02:00:00.000Z')
    ]);

    expect(report.combination_gain).toMatchObject({
      combined_events: 1,
      solo_events: 1,
      combined_success_rate: 1,
      solo_success_rate: 0,
      gain: 1
    });
    expect(report.combination_gain.pairs).toHaveLength(1);
    expect(report.combination_gain.pairs[0]).toMatchObject({
      a: 'a',
      b: 'b',
      co_use: 1,
      success: 1,
      success_rate: 1
    });
  });

  it('computes combined vs solo success rates and lists catalog pairs', () => {
    const report = evaluateMetrics([unit('alpha'), unit('beta'), unit('gamma')], [
      ev('alpha', 'success', 'c1', '2026-12-28T01:00:00.000Z', ['beta']),
      ev('beta', 'success', 'c2', '2026-12-28T02:00:00.000Z', ['alpha', 'phase1-import']),
      ev('gamma', 'success', 'c3', '2026-12-28T03:00:00.000Z'),
      ev('gamma', 'fail', 'c4', '2026-12-28T04:00:00.000Z')
    ]);

    expect(report.combination_gain).toMatchObject({
      combined_events: 2,
      solo_events: 2,
      combined_success_rate: 1,
      solo_success_rate: 0.5,
      gain: 0.5
    });
    expect(report.combination_gain.pairs).toHaveLength(1);
    expect(report.combination_gain.pairs[0]).toMatchObject({
      a: 'alpha',
      b: 'beta',
      co_use: 2,
      success: 2,
      fail: 0,
      abandoned: 0,
      success_rate: 1
    });
  });

  it('just misses: unknown partners and self-pairs stay on the solo side', () => {
    const report = evaluateMetrics([unit('alpha'), unit('beta'), unit('gamma')], [
      ev('alpha', 'success', 'c1', '2026-12-28T01:00:00.000Z', ['outside']),
      ev('alpha', 'success', 'c2', '2026-12-28T02:00:00.000Z', ['alpha']),
      ev('alpha', 'success', 'c3', '2026-12-28T03:00:00.000Z', ['beta']),
      ev('gamma', 'fail', 'c4', '2026-12-28T04:00:00.000Z')
    ]);

    // 只有第三条事件是目录内组合（alpha + beta）；outside / self 都算单用
    expect(report.combination_gain).toMatchObject({
      combined_events: 1,
      solo_events: 3,
      combined_success_rate: 1,
      solo_success_rate: round4(2 / 3),
      gain: round4(1 - 2 / 3)
    });
    expect(report.combination_gain.pairs).toHaveLength(1);
    expect(report.combination_gain.pairs[0]).toMatchObject({
      a: 'alpha',
      b: 'beta',
      co_use: 1,
      success: 1
    });
  });

  it('counts fail and abandoned in the rates and per-pair success_rate', () => {
    const report = evaluateMetrics([unit('a'), unit('b'), unit('c')], [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z', ['b']),
      ev('a', 'fail', 'c2', '2026-12-28T02:00:00.000Z', ['b']),
      ev('a', 'abandoned', 'c3', '2026-12-28T03:00:00.000Z', ['b']),
      ev('c', 'success', 'c4', '2026-12-28T04:00:00.000Z'),
      ev('c', 'success', 'c5', '2026-12-28T05:00:00.000Z')
    ]);

    expect(report.combination_gain).toMatchObject({
      combined_events: 3,
      solo_events: 2,
      combined_success_rate: round4(1 / 3),
      solo_success_rate: 1,
      gain: round4(1 / 3 - 1)
    });
    expect(report.combination_gain.gain).toBe(-0.6667);
    expect(report.combination_gain.pairs[0]).toMatchObject({
      a: 'a',
      b: 'b',
      co_use: 3,
      success: 1,
      fail: 1,
      abandoned: 1,
      success_rate: round4(1 / 3)
    });
  });

  it('returns null when the combined side has no events', () => {
    const report = evaluateMetrics([unit('a'), unit('b')], [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'fail', 'c1', '2026-12-28T02:00:00.000Z')
    ]);

    expect(report.combination_gain).toBeNull();
  });

  it('returns null when the solo side has no events', () => {
    const report = evaluateMetrics([unit('a'), unit('b')], [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z', ['b']),
      ev('a', 'fail', 'c2', '2026-12-28T02:00:00.000Z', ['b'])
    ]);

    expect(report.combination_gain).toBeNull();
  });

  it('does not fabricate a gain from unknown assets paired with catalog units', () => {
    const report = evaluateMetrics([unit('a')], [
      ev('ghost', 'success', 'c1', '2026-12-28T01:00:00.000Z', ['a'])
    ]);

    expect(report.combination_gain).toBeNull();
    expect(report.unknown_assets).toEqual(['ghost']);
  });
});

/* -------------------------------------------------------------------------- */
/*  half-life                                                                 */
/* -------------------------------------------------------------------------- */

describe('half-life', () => {
  const latest = '2026-12-28T07:34:32.755Z';

  it('just meets: an event exactly HALF_LIFE_DAYS old has weight 0.5', () => {
    const report = evaluateMetrics([unit('a')], [
      ev('a', 'success', 'c1', minusDays(latest, 90))
    ], { now: latest });

    expect(report.half_life.assumption_days).toBe(90);
    expect(report.half_life.as_of).toBe(latest);
    expect(report.half_life.measured_days).toBeNull();
    expect(report.half_life.decayed_events).toBe(0.5);
    expect(report.half_life.decayed_success).toBe(0.5);
    expect(report.half_life.assets[0]).toMatchObject({
      age_days: 90,
      weight: 0.5,
      decayed_events: 0.5,
      decayed_success: 0.5
    });
  });

  it('just misses: one day short of HALF_LIFE_DAYS has not yet halved', () => {
    const report = evaluateMetrics([unit('a')], [
      ev('a', 'success', 'c1', minusDays(latest, 89))
    ], { now: latest });

    expect(report.half_life.assets[0].age_days).toBe(89);
    expect(report.half_life.assets[0].weight).toBe(round4(Math.pow(0.5, 89 / 90)));
    expect(report.half_life.assets[0].weight).toBe(0.5039);
    expect(report.half_life.assets[0].weight).toBeGreaterThan(0.5);
    expect(report.half_life.decayed_events).toBe(0.5039);
  });

  it('decays every event by 0.5^(age_days / HALF_LIFE_DAYS) anchored at the latest event', () => {
    const report = evaluateMetrics([unit('a'), unit('b')], [
      // 乱序输入：as_of 应该取最晚事件，而不是数组最后一条
      ev('b', 'success', 'c3', minusDays(latest, 45)),
      ev('a', 'fail', 'c2', minusDays(latest, 90)),
      ev('a', 'success', 'c1', latest)
    ]);

    expect(report.half_life).toEqual({
      assumption_days: 90,
      as_of: latest,
      measured_days: null,
      decayed_events: round4(1 + 0.5 + Math.pow(0.5, 45 / 90)),
      decayed_success: round4(1 + Math.pow(0.5, 45 / 90)),
      assets: [
        {
          asset_id: 'a',
          events: 2,
          success: 1,
          last_at: latest,
          age_days: 0,
          weight: 1,
          decayed_events: 1.5,
          decayed_success: 1
        },
        {
          asset_id: 'b',
          events: 1,
          success: 1,
          last_at: minusDays(latest, 45),
          age_days: 45,
          weight: 0.7071,
          decayed_events: 0.7071,
          decayed_success: 0.7071
        }
      ]
    });
  });

  it('just meets: a valid timestamp produces a half-life report; just misses: an unusable timestamp yields null', () => {
    const valid = evaluateMetrics([unit('a')], [ev('a', 'success', 'c1', latest)]);
    const invalid = evaluateMetrics([unit('a')], [
      ev('a', 'success', 'c1', 'not-a-date'),
      ev('a', 'fail', 'c2', '')
    ]);

    expect(valid.half_life).not.toBeNull();
    expect(valid.half_life.as_of).toBe(latest);
    expect(invalid.events_count).toBe(2);
    expect(invalid.half_life).toBeNull();
    // 事件仍计入复用统计，只是无法按时间衰减
    expect(invalid.reuse.used_assets).toBe(1);
  });

  it('uses opts.half_life_days / opts.assumptions overrides in the decay formula', () => {
    const thirtyDay = evaluateMetrics([unit('a')], [
      ev('a', 'success', 'c1', minusDays(latest, 30))
    ], { now: latest, half_life_days: 30 });

    expect(thirtyDay.assumptions).toEqual({ half_life_days: 30 });
    expect(thirtyDay.half_life.assumption_days).toBe(30);
    expect(thirtyDay.half_life.assets[0].weight).toBe(0.5);
    expect(thirtyDay.half_life.decayed_events).toBe(0.5);

    const nested = evaluateMetrics([unit('a')], [
      ev('a', 'success', 'c1', minusDays(latest, 45))
    ], { now: latest, assumptions: { half_life_days: 45 } });

    expect(nested.assumptions).toEqual({ half_life_days: 45 });
    expect(nested.half_life.assumption_days).toBe(45);
    expect(nested.half_life.assets[0].weight).toBe(0.5);
  });

  it('counts non-success events in decayed_events but not in decayed_success', () => {
    const report = evaluateMetrics([unit('a')], [
      ev('a', 'success', 'c1', latest),
      ev('a', 'fail', 'c2', latest)
    ]);

    expect(report.half_life.decayed_events).toBe(2);
    expect(report.half_life.decayed_success).toBe(1);
    expect(report.half_life.assets[0]).toMatchObject({
      events: 2,
      success: 1,
      age_days: 0,
      weight: 1,
      decayed_events: 2,
      decayed_success: 1
    });
  });
});

/* -------------------------------------------------------------------------- */
/*  GET /api/metrics                                                          */
/* -------------------------------------------------------------------------- */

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
    get: async (name) => (store.has(name) ? store.get(name) : null)
  };
}

let clientNumber = 0;

async function invokeWithKv(path, kv, method = 'GET') {
  clientNumber += 1;
  const request = new Request(`https://example.test/api/${path}`, {
    method,
    headers: { 'CF-Connecting-IP': `198.51.100.${clientNumber}` }
  });
  const response = await onRequest({ request, env: kv ? { REUSE_EVENTS: kv } : {}, params: { path } });
  return { response, payload: response.status === 204 ? null : await response.json() };
}

describe('metrics endpoint', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('answers 503 storage_unbound when the REUSE_EVENTS binding is missing', async () => {
    const { response, payload } = await invokeWithKv('metrics', null);

    expect(response.status).toBe(503);
    expect(payload).toMatchObject({ ok: false, error: 'storage_unbound' });
    expect(payload).not.toHaveProperty('reuse');
    expect(payload).not.toHaveProperty('combination_gain');
    expect(payload).not.toHaveProperty('half_life');
  });

  it('reports empty data honestly over HTTP', async () => {
    const { response, payload } = await invokeWithKv('metrics', createMockKv([]));

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ ok: true, events_count: 0, units_total: 616, unknown_assets: [] });
    expect(payload.reuse).toEqual({
      used_assets: 0,
      coverage: 0,
      events_per_unit: 0,
      success: 0,
      fail: 0,
      abandoned: 0,
      success_rate: null,
      callers: 0,
      by_asset: []
    });
    expect(payload.combination_gain).toBeNull();
    expect(payload.half_life).toBeNull();
    expect(payload.buckets.self).toMatchObject({ events_count: 0, units_total: 35 });
    expect(payload.buckets.imported).toMatchObject({ events_count: 0, units_total: 581 });
    expect(payload.buckets.self.reuse.coverage).toBe(0);
    expect(payload.buckets.imported.reuse.coverage).toBe(0);
  });

  it('reports 2/616 overall and bucketed 1/35 self / 1/581 imported for the two live events', async () => {
    const { response, payload } = await invokeWithKv('metrics', createMockKv([LIVE_EVENT, IMPORTED_LIVE_EVENT]));

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ ok: true, events_count: 2, units_total: 616, unknown_assets: [] });
    expect(payload.reuse.used_assets).toBe(2);
    expect(payload.reuse.coverage).toBe(0.0032);
    expect(payload.buckets.self).toMatchObject({ events_count: 1, units_total: 35 });
    expect(payload.buckets.self.reuse.used_assets).toBe(1);
    expect(payload.buckets.self.reuse.coverage).toBe(0.0286);
    expect(payload.buckets.imported).toMatchObject({ events_count: 1, units_total: 581 });
    expect(payload.buckets.imported.reuse.used_assets).toBe(1);
    expect(payload.buckets.imported.reuse.coverage).toBe(0.0017);
  });

  it('reports the live event as 1/616 coverage and a weight-1 half-life at a pinned clock', async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-28T08:34:32.755Z'));

    const { response, payload } = await invokeWithKv('metrics', createMockKv([LIVE_EVENT]));

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({ ok: true, events_count: 1, units_total: 616, unknown_assets: [] });
    expect(payload.assumptions).toEqual({ half_life_days: 90 });
    expect(payload.reuse.used_assets).toBe(1);
    expect(payload.reuse.coverage).toBe(0.0016);
    expect(payload.reuse.events_per_unit).toBe(0.0016);
    expect(payload.reuse.success).toBe(1);
    expect(payload.reuse.success_rate).toBe(1);
    expect(payload.reuse.callers).toBe(1);
    expect(payload.combination_gain).toBeNull();
    expect(payload.half_life.assumption_days).toBe(90);
    expect(payload.half_life.as_of).toBe('2026-12-28T08:34:32.755Z');
    expect(payload.half_life.measured_days).toBeNull();
    expect(payload.half_life.decayed_events).toBe(0.9997);
    expect(payload.half_life.decayed_success).toBe(0.9997);
    expect(payload.half_life.assets[0]).toMatchObject({
      asset_id: 'tool-failure-review-template',
      events: 1,
      success: 1,
      last_at: '2026-12-28T07:34:32.755Z',
      age_days: 0.0417,
      weight: 0.9997,
      decayed_events: 0.9997,
      decayed_success: 0.9997
    });
    expect(payload.buckets.self).toMatchObject({ events_count: 1, units_total: 35 });
    expect(payload.buckets.self.reuse.coverage).toBe(0.0286);
    expect(payload.buckets.imported).toMatchObject({ events_count: 0, units_total: 581 });
    expect(payload.buckets.imported.reuse.coverage).toBe(0);
  });

  it('computes combination gain and reuse from events over the catalog', async () => {
    const events = [
      {
        asset_id: 'tool-failure-review-template',
        partners: ['case-alert-false-positive-fix'],
        result: 'success',
        cost: null,
        caller: 'athena',
        at: '2026-12-28T01:00:00.000Z'
      },
      {
        asset_id: 'case-alert-false-positive-fix',
        partners: ['tool-failure-review-template'],
        result: 'fail',
        cost: null,
        caller: 'daedalus',
        at: '2026-12-28T02:00:00.000Z'
      },
      {
        asset_id: 'ce.general.redline_audit',
        partners: [],
        result: 'success',
        cost: null,
        caller: 'athena',
        at: '2026-12-28T03:00:00.000Z'
      }
    ];
    const { response, payload } = await invokeWithKv('metrics', createMockKv(events));

    expect(response.status).toBe(200);
    expect(payload.events_count).toBe(3);
    expect(payload.units_total).toBe(616);
    expect(payload.unknown_assets).toEqual([]);
    expect(payload.reuse.used_assets).toBe(2);
    expect(payload.reuse.coverage).toBe(0.0032);
    expect(payload.reuse.success).toBe(2);
    expect(payload.reuse.fail).toBe(1);
    expect(payload.combination_gain).toMatchObject({
      combined_events: 2,
      solo_events: 1,
      combined_success_rate: 0.5,
      solo_success_rate: 1,
      gain: -0.5
    });
    expect(payload.combination_gain.pairs).toHaveLength(1);
    expect(payload.combination_gain.pairs[0]).toMatchObject({
      a: 'case-alert-false-positive-fix',
      b: 'tool-failure-review-template',
      co_use: 2,
      success: 1,
      fail: 1,
      abandoned: 0,
      success_rate: 0.5
    });
    expect(payload.half_life).not.toBeNull();
  });

  it('remains read-only: POST /api/metrics is not routed', async () => {
    const { response, payload } = await invokeWithKv('metrics', createMockKv([LIVE_EVENT]), 'POST');

    expect(response.status).toBe(404);
    expect(payload).toMatchObject({ ok: false, error: 'not_found' });
  });
});
