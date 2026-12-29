import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { onRequest } from '../functions/api/[[path]].js';
import { evaluateSelection } from '../lib/selection.mjs';
import {
  applyLifecycleOverrides,
  applySelection,
  evidenceSignature,
  normalizeAppliedLog,
  proposalSignature
} from '../lib/selection-apply.mjs';
import { buildCatalog } from '../scripts/build-catalog.mjs';
import { loadAppliedLog, parseArgs, run } from '../scripts/selection-apply.mjs';

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const LEDGER_PATH = 'data/selection-applied.json';
const AT = '2026-12-29T00:00:00.000Z';

function unit(id, state) {
  return { id, lifecycle: { state } };
}

function ev(asset_id, result, caller, at, partners = []) {
  return { asset_id, result, caller, at, partners };
}

// 3 条 success、2 个 caller —— 刚好达到 promote 阈值。
function promoteEvents(asset = 'a') {
  return [
    ev(asset, 'success', 'c1', '2026-12-28T01:00:00.000Z'),
    ev(asset, 'success', 'c2', '2026-12-28T02:00:00.000Z'),
    ev(asset, 'success', 'c1', '2026-12-28T03:00:00.000Z')
  ];
}

function demoteEvents(asset = 'a') {
  return [
    ev(asset, 'success', 'c1', '2026-12-28T01:00:00.000Z'),
    ev(asset, 'fail', 'c1', '2026-12-28T02:00:00.000Z'),
    ev(asset, 'abandoned', 'c2', '2026-12-28T03:00:00.000Z')
  ];
}

function retireEvents(asset = 'a') {
  return [
    ev(asset, 'success', 'c1', '2026-12-28T01:00:00.000Z'),
    ev(asset, 'fail', 'c1', '2026-12-28T02:00:00.000Z'),
    ev(asset, 'abandoned', 'c2', '2026-12-28T03:00:00.000Z'),
    ev(asset, 'fail', 'c2', '2026-12-28T04:00:00.000Z')
  ];
}

function captureStdout() {
  let buffer = '';
  return {
    stream: { write(chunk) { buffer += String(chunk); } },
    text() { return buffer; }
  };
}

const tempDirs = [];
function makeRoot({ records = [], applied = [], events, wrapEvents = false } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'akb-selection-apply-'));
  tempDirs.push(root);
  mkdirSync(join(root, 'data'), { recursive: true });
  writeFileSync(join(root, 'data/catalog.local.json'), JSON.stringify({ records }, null, 2) + '\n');
  if (applied !== null) {
    writeFileSync(join(root, LEDGER_PATH), JSON.stringify(applied, null, 2) + '\n');
  }
  const eventsPath = join(root, 'events.json');
  if (events !== undefined) {
    writeFileSync(join(eventsPath), JSON.stringify(wrapEvents ? { events } : events, null, 2) + '\n');
  }
  return { root, eventsPath };
}

afterEach(() => {
  while (tempDirs.length) rmSync(tempDirs.pop(), { recursive: true, force: true });
});

describe('apply loop on empty data (the live data fact)', () => {
  it('0 events -> 0 proposals -> 0 applied, asserted field by field', () => {
    const units = [unit('a', 'discovered'), unit('b', 'validated'), unit('c', 'deprecated')];
    const report = evaluateSelection(units, []);

    expect(report.events_count).toBe(0);
    expect(report.proposals).toEqual([]);
    expect(report.combinations).toEqual([]);
    expect(report.unresolved_partners).toEqual([]);
    expect(report.unknown_assets).toEqual([]);

    const result = applySelection(units, [], [], { at: AT });
    expect(result).toEqual({ applied: [], skipped: [], log: [] });
    expect(Array.isArray(result.applied)).toBe(true);
    expect(Array.isArray(result.skipped)).toBe(true);
    expect(Array.isArray(result.log)).toBe(true);
    expect(result.applied).toHaveLength(0);
    expect(result.skipped).toHaveLength(0);
    expect(result.log).toHaveLength(0);

    const changed = applyLifecycleOverrides(units, result.log);
    expect(changed).toEqual(units);
    expect(units.map((item) => item.lifecycle.state)).toEqual(['discovered', 'validated', 'deprecated']);
  });

  it('with the real catalog (35 units) and an empty ledger: 0 proposals, 0 applied', () => {
    const catalog = JSON.parse(readFileSync(resolve(REPO_ROOT, 'data/catalog.local.json'), 'utf8'));
    const ledger = JSON.parse(readFileSync(resolve(REPO_ROOT, LEDGER_PATH), 'utf8'));
    expect(catalog.records).toHaveLength(616);
    expect(ledger).toEqual([]);

    const report = evaluateSelection(catalog.records, []);
    expect(report.events_count).toBe(0);
    expect(report.proposals).toEqual([]);

    const result = applySelection(catalog.records, [], ledger, { at: AT });
    expect(result.applied).toEqual([]);
    expect(result.skipped).toEqual([]);
    expect(result.log).toEqual([]);
  });

  it('keeps an existing ledger untouched when there are no proposals (dry-run or write)', () => {
    const ledger = [{
      at: AT,
      asset_id: 'b',
      from: 'verified',
      to: 'validated',
      action: 'promote',
      reason: 'earlier evidence',
      evidence: []
    }];
    const committed = applySelection([unit('a', 'discovered')], [], ledger, { at: '2026-12-30T00:00:00.000Z' });
    expect(committed.applied).toEqual([]);
    expect(committed.skipped).toEqual([]);
    expect(committed.log).toEqual(ledger);
    expect(committed.log).toHaveLength(1);

    const dry = applySelection([unit('a', 'discovered')], [], ledger, { at: AT, dryRun: true });
    expect(dry.applied).toEqual([]);
    expect(dry.skipped).toEqual([]);
    expect(dry.log).toEqual(ledger);
  });
});

describe('apply loop positive controls: promote / demote / retire', () => {
  it('promote: 3 success from 2 callers -> applied entry + lifecycle.state becomes to', () => {
    const units = [unit('a', 'discovered')];
    const events = promoteEvents();
    const report = evaluateSelection(units, events);

    expect(report.events_count).toBe(3);
    expect(report.proposals).toHaveLength(1);
    const proposal = report.proposals[0];
    expect(proposal).toMatchObject({
      asset_id: 'a',
      from: 'discovered',
      to: 'validated',
      action: 'promote'
    });
    expect(proposal.reason).toContain('success 3/3');
    expect(proposal.reason).toContain('callers 2');
    expect(proposal.evidence).toEqual([
      { at: '2026-12-28T01:00:00.000Z', result: 'success', caller: 'c1' },
      { at: '2026-12-28T02:00:00.000Z', result: 'success', caller: 'c2' },
      { at: '2026-12-28T03:00:00.000Z', result: 'success', caller: 'c1' }
    ]);

    const before = JSON.stringify(units);
    const result = applySelection(units, events, [], { at: AT });

    expect(result.skipped).toEqual([]);
    expect(result.applied).toHaveLength(1);
    expect(result.applied[0]).toEqual({
      at: AT,
      asset_id: 'a',
      from: 'discovered',
      to: 'validated',
      action: 'promote',
      reason: proposal.reason,
      evidence: proposal.evidence
    });
    expect(Object.keys(result.applied[0]).sort()).toEqual([
      'action', 'asset_id', 'at', 'evidence', 'from', 'reason', 'to'
    ]);
    expect(result.log).toEqual(result.applied);
    expect(result.log).toHaveLength(1);
    expect(result.log[0].evidence).toHaveLength(3);

    const overridden = applyLifecycleOverrides(units, result.log);
    expect(overridden).toHaveLength(1);
    expect(overridden[0].id).toBe('a');
    expect(overridden[0].lifecycle.state).toBe('validated');
    expect(overridden[0].lifecycle.state).toBe(proposal.to);
    // purity: the input units are untouched
    expect(units[0].lifecycle.state).toBe('discovered');
    expect(JSON.stringify(units)).toBe(before);
  });

  it('dryRun: true computes the same applied entry but does not merge it into log', () => {
    const units = [unit('a', 'discovered')];
    const events = promoteEvents();
    const existing = [{
      at: '2026-12-28T00:00:00.000Z',
      asset_id: 'other',
      from: 'verified',
      to: 'validated',
      action: 'promote',
      reason: 'earlier',
      evidence: []
    }];

    const dry = applySelection(units, events, existing, { at: AT, dryRun: true });
    const wet = applySelection(units, events, existing, { at: AT });

    expect(dry.applied).toHaveLength(1);
    expect(dry.applied[0]).toMatchObject({ asset_id: 'a', from: 'discovered', to: 'validated', action: 'promote', at: AT });
    expect(dry.skipped).toEqual([]);
    expect(dry.log).toEqual(existing);
    expect(dry.log).toHaveLength(1);
    expect(wet.log).toHaveLength(2);
    expect(wet.log[0]).toEqual(existing[0]);
    expect(wet.log[1]).toEqual(dry.applied[0]);
  });

  it('does not apply anything when the evidence is one success short of the threshold', () => {
    const units = [unit('a', 'discovered')];
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T02:00:00.000Z')
    ];
    expect(evaluateSelection(units, events).proposals).toEqual([]);

    const result = applySelection(units, events, [], { at: AT });
    expect(result.applied).toEqual([]);
    expect(result.skipped).toEqual([]);
    expect(result.log).toEqual([]);
    expect(units[0].lifecycle.state).toBe('discovered');
  });

  it('passes threshold overrides through opts to evaluateSelection', () => {
    const units = [unit('a', 'discovered')];
    const events = [
      ev('a', 'success', 'c1', '2026-12-28T01:00:00.000Z'),
      ev('a', 'success', 'c2', '2026-12-28T02:00:00.000Z')
    ];

    expect(applySelection(units, events, [], { at: AT }).applied).toEqual([]);
    const relaxed = applySelection(units, events, [], { at: AT, promote: { min_success: 2 } });
    expect(relaxed.applied).toHaveLength(1);
    expect(relaxed.applied[0]).toMatchObject({
      asset_id: 'a',
      from: 'discovered',
      to: 'validated',
      action: 'promote'
    });
  });

  it('tolerates null opts (defaults at to an ISO timestamp)', () => {
    const result = applySelection([unit('a', 'discovered')], promoteEvents(), [], null);

    expect(result.applied).toHaveLength(1);
    expect(result.log).toHaveLength(1);
    expect(new Date(result.applied[0].at).toISOString()).toBe(result.applied[0].at);
  });

  it('demote: validated with 1/3 success -> deprecated', () => {
    const units = [unit('a', 'validated')];
    const events = demoteEvents();
    const report = evaluateSelection(units, events);

    expect(report.proposals).toHaveLength(1);
    const proposal = report.proposals[0];
    expect(proposal).toMatchObject({
      asset_id: 'a',
      from: 'validated',
      to: 'deprecated',
      action: 'demote'
    });
    expect(proposal.reason).toContain('total 3');
    expect(proposal.reason).toContain('success 1/3');

    const result = applySelection(units, events, [], { at: AT });
    expect(result.skipped).toEqual([]);
    expect(result.applied).toHaveLength(1);
    expect(result.applied[0]).toMatchObject({
      at: AT,
      asset_id: 'a',
      from: 'validated',
      to: 'deprecated',
      action: 'demote'
    });
    expect(result.applied[0].evidence).toEqual(proposal.evidence);
    expect(result.log).toHaveLength(1);

    const overridden = applyLifecycleOverrides(units, result.log);
    expect(overridden[0].lifecycle.state).toBe('deprecated');
    expect(overridden[0].lifecycle.state).toBe(proposal.to);
    expect(units[0].lifecycle.state).toBe('validated');
  });

  it('retire: deprecated with 3 trailing non-success -> retired (terminal, no further proposals)', () => {
    const units = [unit('a', 'deprecated')];
    const events = retireEvents();
    const report = evaluateSelection(units, events);

    expect(report.proposals).toHaveLength(1);
    const proposal = report.proposals[0];
    expect(proposal).toMatchObject({
      asset_id: 'a',
      from: 'deprecated',
      to: 'retired',
      action: 'retire'
    });
    expect(proposal.reason).toContain('末尾连续 3');

    const result = applySelection(units, events, [], { at: AT });
    expect(result.skipped).toEqual([]);
    expect(result.applied).toHaveLength(1);
    expect(result.applied[0]).toMatchObject({
      at: AT,
      asset_id: 'a',
      from: 'deprecated',
      to: 'retired',
      action: 'retire'
    });
    expect(result.log).toHaveLength(1);

    const overridden = applyLifecycleOverrides(units, result.log);
    expect(overridden[0].lifecycle.state).toBe('retired');

    // retired is terminal: re-evaluating against the overridden state yields nothing.
    expect(evaluateSelection(overridden, events).proposals).toEqual([]);
    const again = applySelection(overridden, events, result.log, { at: '2026-12-30T00:00:00.000Z' });
    expect(again.applied).toEqual([]);
    expect(again.skipped).toEqual([]);
    expect(again.log).toEqual(result.log);
  });

  it('chains promote -> demote -> retire through the append-only ledger, latest state wins', () => {
    const discovered = [unit('a', 'discovered')];

    const step1 = applySelection(discovered, promoteEvents(), [], { at: '2026-12-29T01:00:00.000Z' });
    expect(step1.log).toHaveLength(1);
    const afterPromote = applyLifecycleOverrides(discovered, step1.log);
    expect(afterPromote[0].lifecycle.state).toBe('validated');

    const badEvents = [
      ev('a', 'fail', 'c1', '2026-12-29T02:00:00.000Z'),
      ev('a', 'fail', 'c2', '2026-12-29T03:00:00.000Z'),
      ev('a', 'abandoned', 'c1', '2026-12-29T04:00:00.000Z')
    ];
    const step2 = applySelection(afterPromote, badEvents, step1.log, { at: '2026-12-29T05:00:00.000Z' });
    expect(step2.applied).toHaveLength(1);
    expect(step2.applied[0]).toMatchObject({ asset_id: 'a', action: 'demote', from: 'validated', to: 'deprecated' });
    expect(step2.log).toHaveLength(2);
    expect(step2.log[0]).toEqual(step1.log[0]);
    const afterDemote = applyLifecycleOverrides(discovered, step2.log);
    expect(afterDemote[0].lifecycle.state).toBe('deprecated');

    const step3 = applySelection(afterDemote, badEvents, step2.log, { at: '2026-12-29T06:00:00.000Z' });
    expect(step3.applied).toHaveLength(1);
    expect(step3.log).toHaveLength(3);
    expect(step3.log.map((entry) => entry.action)).toEqual(['promote', 'demote', 'retire']);
    expect(step3.log.map((entry) => entry.at)).toEqual([
      '2026-12-29T01:00:00.000Z',
      '2026-12-29T05:00:00.000Z',
      '2026-12-29T06:00:00.000Z'
    ]);
    expect(applyLifecycleOverrides(discovered, step3.log)[0].lifecycle.state).toBe('retired');
  });
});

describe('idempotence', () => {
  it('applying the same proposal twice records only one entry', () => {
    const units = [unit('a', 'discovered')];
    const events = promoteEvents();
    const report = evaluateSelection(units, events);
    const proposal = report.proposals[0];

    const first = applySelection(units, events, [], { at: AT });
    const second = applySelection(units, events, first.log, { at: '2026-12-30T00:00:00.000Z' });

    expect(first.applied).toHaveLength(1);
    expect(second.applied).toEqual([]);
    expect(second.skipped).toHaveLength(1);
    expect(second.skipped[0]).toEqual(proposal);
    expect(second.log).toHaveLength(1);
    expect(second.log).toEqual(first.log);
    expect(second.log[0].at).toBe(AT);
  });

  it('a second pass over the overridden state produces no proposal and no new entry', () => {
    const units = [unit('a', 'discovered')];
    const events = promoteEvents();
    const first = applySelection(units, events, [], { at: AT });
    const overridden = applyLifecycleOverrides(units, first.log);

    const secondReport = evaluateSelection(overridden, events);
    expect(secondReport.events_count).toBe(3);
    expect(secondReport.proposals).toEqual([]);

    const second = applySelection(overridden, events, first.log, { at: '2026-12-30T00:00:00.000Z' });
    expect(second.applied).toEqual([]);
    expect(second.skipped).toEqual([]);
    expect(second.log).toEqual(first.log);
    expect(second.log).toHaveLength(1);
  });

  it('dedupes against the ledger even when the unit state has not been overridden yet', () => {
    const units = [unit('a', 'discovered')];
    const events = promoteEvents();
    const first = applySelection(units, events, [], { at: AT });

    // Same raw units (state still discovered) + same evidence -> same proposal signature.
    const second = applySelection(units, events, first.log, { at: '2026-12-30T00:00:00.000Z' });
    expect(second.applied).toEqual([]);
    expect(second.skipped).toHaveLength(1);
    expect(second.log).toEqual(first.log);
  });

  it('evidenceSignature is key-order independent canonical JSON', () => {
    const a = evidenceSignature([{ at: '2026-12-28T01:00:00.000Z', result: 'success', caller: 'c1' }]);
    const b = evidenceSignature([{ caller: 'c1', at: '2026-12-28T01:00:00.000Z', result: 'success' }]);

    expect(a).toBe('[{"at":"2026-12-28T01:00:00.000Z","caller":"c1","result":"success"}]');
    expect(b).toBe(a);
    expect(evidenceSignature(null)).toBe('[]');
    expect(evidenceSignature([{ at: 'x' }])).toBe('[{"at":"x"}]');
  });

  it('proposalSignature = asset_id + to + evidence signature (not from/action/reason)', () => {
    const evidence = [{ at: '2026-12-28T01:00:00.000Z', result: 'success', caller: 'c1' }];
    const signature = proposalSignature({
      asset_id: 'a',
      from: 'discovered',
      to: 'validated',
      action: 'promote',
      reason: 'r',
      evidence
    });

    expect(signature).toBe(`a\u0000validated\u0000${evidenceSignature(evidence)}`);
    expect(proposalSignature({ asset_id: 'a', to: 'validated', evidence })).toBe(signature);
    expect(proposalSignature({
      asset_id: 'a',
      to: 'validated',
      evidence: [...evidence, { at: '2026-12-28T02:00:00.000Z', result: 'success', caller: 'c2' }]
    })).not.toBe(signature);
  });
});

describe('normalizeAppliedLog', () => {
  const entry = { asset_id: 'a', to: 'validated' };

  it('keeps only object entries from an array', () => {
    expect(normalizeAppliedLog([null, 'x', 3, entry])).toEqual([entry]);
    expect(normalizeAppliedLog([])).toEqual([]);
  });

  it('accepts { applied } / { log } / { records } wrappers and rejects everything else', () => {
    expect(normalizeAppliedLog({ applied: [entry, null] })).toEqual([entry]);
    expect(normalizeAppliedLog({ log: [entry] })).toEqual([entry]);
    expect(normalizeAppliedLog({ applied_log: [entry] })).toEqual([entry]);
    expect(normalizeAppliedLog({ appliedLog: [entry] })).toEqual([entry]);
    expect(normalizeAppliedLog({ records: [entry] })).toEqual([entry]);
    expect(normalizeAppliedLog({ other: [entry] })).toEqual([]);
    expect(normalizeAppliedLog(null)).toEqual([]);
    expect(normalizeAppliedLog(undefined)).toEqual([]);
    expect(normalizeAppliedLog('not-a-ledger')).toEqual([]);
  });
});

describe('applyLifecycleOverrides (ledger as state override layer)', () => {
  it('only changes lifecycle.state of matching units and preserves the rest of lifecycle', () => {
    const units = [
      {
        id: 'a',
        lifecycle: {
          state: 'discovered',
          version: '0.1.0',
          created_at: '2026-11-01T00:00:00.000Z',
          updated_at: null,
          import_layer: 'A'
        }
      },
      unit('b', 'validated')
    ];
    const ledger = [{
      at: AT,
      asset_id: 'a',
      from: 'discovered',
      to: 'validated',
      action: 'promote',
      reason: 'success 3/3',
      evidence: []
    }];
    const before = JSON.stringify(units);

    const overridden = applyLifecycleOverrides(units, ledger);
    expect(overridden[0]).toEqual({
      id: 'a',
      lifecycle: {
        state: 'validated',
        version: '0.1.0',
        created_at: '2026-11-01T00:00:00.000Z',
        updated_at: null,
        import_layer: 'A'
      }
    });
    expect(overridden[1]).toEqual(unit('b', 'validated'));
    expect(overridden).not.toBe(units);
    expect(overridden[0]).not.toBe(units[0]);
    expect(JSON.stringify(units)).toBe(before);
  });

  it('uses the latest ledger entry per asset when several entries exist', () => {
    const units = [unit('a', 'verified')];
    const ledger = [
      { at: '2026-12-29T01:00:00.000Z', asset_id: 'a', from: 'verified', to: 'deprecated', action: 'demote', reason: '', evidence: [] },
      { at: '2026-12-29T02:00:00.000Z', asset_id: 'a', from: 'deprecated', to: 'retired', action: 'retire', reason: '', evidence: [] }
    ];

    expect(applyLifecycleOverrides(units, ledger.slice(0, 1))[0].lifecycle.state).toBe('deprecated');
    expect(applyLifecycleOverrides(units, ledger)[0].lifecycle.state).toBe('retired');
  });

  it('handles string/missing lifecycle, ignores unknown assets and records without a valid to', () => {
    const units = [
      { id: 's', lifecycle: 'verified' },
      { id: 'm' },
      { id: 'u', lifecycle: { state: 'validated' } },
      { id: 'n', lifecycle: { state: 'validated' } }
    ];
    const ledger = [
      { asset_id: 's', to: 'validated' },
      { asset_id: 'm', to: 'deprecated' },
      { asset_id: 'ghost', to: 'retired' },
      { asset_id: 'u', to: '' },
      { asset_id: 'n', to: 123 }
    ];
    const overridden = applyLifecycleOverrides(units, ledger);

    expect(overridden[0].lifecycle).toEqual({ state: 'validated' });
    expect(overridden[1].lifecycle).toEqual({ state: 'deprecated' });
    expect(overridden[2].lifecycle.state).toBe('validated');
    expect(overridden[3].lifecycle.state).toBe('validated');
    expect(overridden.map((item) => item.id)).toEqual(['s', 'm', 'u', 'n']);
  });

  it('accepts a wrapped ledger and returns the units unchanged for empty input', () => {
    const units = [unit('a', 'discovered'), unit('b', 'validated')];
    expect(applyLifecycleOverrides(units, [])).toEqual(units);
    expect(applyLifecycleOverrides(units, null)).toEqual(units);
    expect(applyLifecycleOverrides(units)).toEqual(units);

    const wrapped = { applied: [{ asset_id: 'a', to: 'retired' }] };
    expect(applyLifecycleOverrides(units, wrapped)[0].lifecycle.state).toBe('retired');
    expect(applyLifecycleOverrides(units, { appliedLog: [{ asset_id: 'a', to: 'retired' }] })[0].lifecycle.state)
      .toBe('retired');
    expect(units[0].lifecycle.state).toBe('discovered');
  });
});

describe('build-catalog override layer', () => {
  const node = (overrides = {}) => ({
    id: 'kb-a',
    vault_type: 'knowledge',
    title: '先定验收标准',
    summary: '开工前定义对的标准',
    recommendation_reason: '验收没定之前不选工具',
    scenario_tags: ['验收', '方法'],
    source_refs: ['docs/x.md'],
    language: 'zh',
    status: 'validated',
    created_at: '2026-11-20T00:00:00.000Z',
    ...overrides
  });

  const visibleAsset = (overrides = {}) => ({
    id: 'ce.general.claim_decomposition',
    kind: 'primitive',
    vault: 'tools',
    name: '主张拆解',
    description: '把论述拆成原子主张',
    summary: '把论述拆成原子主张',
    tags: ['origin:general'],
    execution: { steps: ['找出断言', '标注类型'], step_count: 2 },
    verification: { status: 'verified', method: 'curated review (compute-recycling)' },
    source: { repo: 'Greatbeing/compute-recycling', path: 'cognitive-engine', license: 'MIT' },
    lifecycle: 'verified',
    quality: { completeness: 0 },
    lineage: {},
    version: '0.1.0',
    content_hash: 'a'.repeat(64),
    import_layer: 'A',
    ...overrides
  });

  it('leaves lifecycle.state at the source value when the ledger is empty', () => {
    const catalog = buildCatalog({ nodes: [node()] }, { visible: [visibleAsset()] }, []);

    expect(catalog.records.map((record) => record.id)).toEqual(['ce.general.claim_decomposition', 'kb-a']);
    expect(catalog.records[0].lifecycle.state).toBe('verified');
    expect(catalog.records[1].lifecycle.state).toBe('validated');
  });

  it('overrides lifecycle.state for both self-owned and imported units while keeping other fields', () => {
    const applied = [
      {
        at: AT,
        asset_id: 'kb-a',
        from: 'validated',
        to: 'deprecated',
        action: 'demote',
        reason: 'fixture demote',
        evidence: []
      },
      {
        at: AT,
        asset_id: 'ce.general.claim_decomposition',
        from: 'verified',
        to: 'validated',
        action: 'promote',
        reason: 'fixture promote',
        evidence: []
      }
    ];
    const catalog = buildCatalog({ nodes: [node()] }, { visible: [visibleAsset()], candidates: [{}, {}] }, applied);

    expect(catalog.record_count).toBe(2);
    expect(catalog.candidate_count).toBe(2);

    const imported = catalog.records.find((record) => record.id === 'ce.general.claim_decomposition');
    expect(imported.lifecycle.state).toBe('validated');
    expect(imported.lifecycle).toMatchObject({ version: '0.1.0', import_layer: 'A' });
    expect(imported.evidence.verification.status).toBe('verified');
    expect(imported.contract).toEqual({ inputs: [], outputs: [], requirements: null });

    const own = catalog.records.find((record) => record.id === 'kb-a');
    expect(own.lifecycle.state).toBe('deprecated');
    expect(own.lifecycle).toMatchObject({ created_at: '2026-11-20T00:00:00.000Z', version: null });
  });

  it('uses the latest ledger entry per asset and ignores unknown assets', () => {
    const applied = [
      { at: '2026-12-29T01:00:00.000Z', asset_id: 'ce.general.claim_decomposition', from: 'verified', to: 'deprecated', action: 'demote', reason: '', evidence: [] },
      { at: '2026-12-29T02:00:00.000Z', asset_id: 'ce.general.claim_decomposition', from: 'deprecated', to: 'retired', action: 'retire', reason: '', evidence: [] },
      { at: '2026-12-29T03:00:00.000Z', asset_id: 'not-in-catalog', from: 'discovered', to: 'validated', action: 'promote', reason: '', evidence: [] }
    ];
    const catalog = buildCatalog({ nodes: [] }, { visible: [visibleAsset()] }, applied);

    expect(catalog.records).toHaveLength(1);
    expect(catalog.records[0].lifecycle.state).toBe('retired');
  });

  it('the build-catalog CLI writes the overridden state into the generated catalog (temp output only)', () => {
    const dir = mkdtempSync(join(tmpdir(), 'akb-selection-apply-build-'));
    tempDirs.push(dir);
    const output = join(dir, 'catalog.local.json');
    const appliedPath = join(dir, 'selection-applied.json');
    const ledger = [{
      at: AT,
      asset_id: 'ce.general.redline_audit',
      from: 'discovered',
      to: 'validated',
      action: 'promote',
      reason: 'fixture promote',
      evidence: []
    }];
    writeFileSync(appliedPath, JSON.stringify(ledger, null, 2) + '\n');

    const originalText = readFileSync(resolve(REPO_ROOT, 'data/catalog.local.json'), 'utf8');
    const original = JSON.parse(originalText);
    expect(original.records.find((record) => record.id === 'ce.general.redline_audit').lifecycle.state)
      .toBe('discovered');

    execFileSync(
      process.execPath,
      ['scripts/build-catalog.mjs', '--output', output, '--applied', appliedPath],
      { cwd: REPO_ROOT, encoding: 'utf8' }
    );

    const generated = JSON.parse(readFileSync(output, 'utf8'));
    expect(generated.record_count).toBe(616);
    const changed = generated.records.find((record) => record.id === 'ce.general.redline_audit');
    expect(changed.lifecycle).toEqual({
      ...original.records.find((record) => record.id === 'ce.general.redline_audit').lifecycle,
      state: 'validated'
    });
    // Only the overridden unit differs from the shipped snapshot.
    const diffIds = generated.records.filter((record) => {
      const source = original.records.find((item) => item.id === record.id);
      return JSON.stringify(record) !== JSON.stringify(source);
    }).map((record) => record.id);
    expect(diffIds).toEqual(['ce.general.redline_audit']);
    expect(generated.records.find((record) => record.id === 'ce.general.claim_decomposition').lifecycle.state)
      .toBe('discovered');
    // the protected snapshot was only read, never rewritten
    expect(readFileSync(resolve(REPO_ROOT, 'data/catalog.local.json'), 'utf8')).toBe(originalText);
  });
});

describe('selection-apply CLI', () => {
  it('parses the documented flags with dry-run as the default mode', () => {
    expect(parseArgs([])).toEqual({ _: [] });
    expect(parseArgs(['--dry-run'])).toEqual({ _: [], 'dry-run': true });
    expect(parseArgs(['--write', '--json'])).toEqual({ _: [], write: true, json: true });
    expect(parseArgs(['--events', 'e.json', '--api', 'https://example.test', '--applied', 'ledger.json', '--now', AT]))
      .toEqual({
        _: [],
        events: 'e.json',
        api: 'https://example.test',
        applied: 'ledger.json',
        now: AT
      });
  });

  it('prints help listing --dry-run / --write / --json / --api / --events / --applied / --now', async () => {
    const { root } = makeRoot({ records: [] });
    const out = captureStdout();
    expect(await run(['--help'], { root, stdout: out.stream })).toBe(0);
    for (const flag of ['--dry-run', '--write', '--json', '--api', '--events', '--applied', '--now']) {
      expect(out.text()).toContain(flag);
    }
  });

  it('defaults to dry-run and reports the live data fact: 0 events -> 0 proposals -> 0 applied', async () => {
    const { root, eventsPath } = makeRoot({ records: [unit('a', 'discovered')], applied: [], events: [] });
    const before = readFileSync(join(root, LEDGER_PATH), 'utf8');

    const out = captureStdout();
    expect(await run(['--events', eventsPath, '--json'], { root, stdout: out.stream })).toBe(0);
    const payload = JSON.parse(out.text());
    expect(payload).toEqual({
      ok: true,
      dry_run: true,
      wrote: false,
      applied_path: LEDGER_PATH,
      events_count: 0,
      proposals_count: 0,
      applied_count: 0,
      skipped_count: 0,
      applied: [],
      skipped: [],
      log: []
    });
    expect(readFileSync(join(root, LEDGER_PATH), 'utf8')).toBe(before);
    expect(JSON.parse(readFileSync(join(root, LEDGER_PATH), 'utf8'))).toEqual([]);

    const human = captureStdout();
    expect(await run(['--events', eventsPath], { root, stdout: human.stream })).toBe(0);
    expect(human.text()).toContain('0 提案 → 0 applied');
    expect(human.text()).toContain('dry-run');
  });

  it('dry-run computes applied entries without writing them (and --write --dry-run stays dry)', async () => {
    const { root, eventsPath } = makeRoot({
      records: [unit('a', 'discovered')],
      applied: [],
      events: promoteEvents()
    });
    const before = readFileSync(join(root, LEDGER_PATH), 'utf8');

    const out = captureStdout();
    expect(await run(['--events', eventsPath, '--json'], { root, stdout: out.stream })).toBe(0);
    const payload = JSON.parse(out.text());
    expect(payload).toMatchObject({
      ok: true,
      dry_run: true,
      wrote: false,
      events_count: 3,
      proposals_count: 1,
      applied_count: 1,
      skipped_count: 0,
      applied: [{
        asset_id: 'a',
        from: 'discovered',
        to: 'validated',
        action: 'promote',
        reason: expect.stringContaining('success 3/3')
      }],
      skipped: [],
      log: []
    });
    expect(payload.applied[0].evidence).toHaveLength(3);
    expect(new Date(payload.applied[0].at).toISOString()).toBe(payload.applied[0].at);
    expect(readFileSync(join(root, LEDGER_PATH), 'utf8')).toBe(before);

    const mixed = captureStdout();
    expect(await run(['--events', eventsPath, '--write', '--dry-run', '--json'], { root, stdout: mixed.stream })).toBe(0);
    expect(JSON.parse(mixed.text())).toMatchObject({ dry_run: true, wrote: false, applied_count: 1, log: [] });
    expect(readFileSync(join(root, LEDGER_PATH), 'utf8')).toBe(before);
  });

  it('--write appends one ledger entry and a second --write is idempotent', async () => {
    const { root, eventsPath } = makeRoot({
      records: [unit('a', 'discovered')],
      applied: [],
      events: promoteEvents()
    });

    const firstOut = captureStdout();
    expect(await run(['--events', eventsPath, '--write', '--json'], { root, stdout: firstOut.stream })).toBe(0);
    const first = JSON.parse(firstOut.text());
    expect(first).toMatchObject({
      ok: true,
      dry_run: false,
      wrote: true,
      applied_path: LEDGER_PATH,
      events_count: 3,
      proposals_count: 1,
      applied_count: 1,
      skipped_count: 0
    });
    expect(first.log).toHaveLength(1);

    const ledgerPath = join(root, LEDGER_PATH);
    const ledgerAfterFirstText = readFileSync(ledgerPath, 'utf8');
    const ledgerAfterFirst = JSON.parse(ledgerAfterFirstText);
    expect(ledgerAfterFirst).toHaveLength(1);
    expect(ledgerAfterFirst).toEqual(first.log);
    expect(ledgerAfterFirst[0]).toMatchObject({
      asset_id: 'a',
      from: 'discovered',
      to: 'validated',
      action: 'promote',
      reason: expect.stringContaining('success 3/3')
    });
    expect(Object.keys(ledgerAfterFirst[0]).sort()).toEqual([
      'action', 'asset_id', 'at', 'evidence', 'from', 'reason', 'to'
    ]);
    expect(ledgerAfterFirst[0].evidence).toHaveLength(3);
    expect(new Date(ledgerAfterFirst[0].at).toISOString()).toBe(ledgerAfterFirst[0].at);

    // Second run with the same evidence: the signature is already in the ledger.
    const secondOut = captureStdout();
    expect(await run(['--events', eventsPath, '--write', '--json'], { root, stdout: secondOut.stream })).toBe(0);
    const second = JSON.parse(secondOut.text());
    expect(second).toMatchObject({
      dry_run: false,
      wrote: false,
      events_count: 3,
      proposals_count: 1,
      applied_count: 0,
      skipped_count: 1
    });
    expect(second.applied).toEqual([]);
    expect(second.skipped).toHaveLength(1);
    expect(second.skipped[0]).toMatchObject({
      asset_id: 'a',
      from: 'discovered',
      to: 'validated',
      action: 'promote'
    });
    expect(second.log).toEqual(ledgerAfterFirst);
    expect(readFileSync(ledgerPath, 'utf8')).toBe(ledgerAfterFirstText);
  });

  it('--write --now stamps the ledger entry with the given timestamp', async () => {
    const { root, eventsPath } = makeRoot({
      records: [unit('a', 'discovered')],
      applied: [],
      events: promoteEvents()
    });
    const out = captureStdout();
    expect(await run(['--events', eventsPath, '--write', '--now', AT, '--json'], { root, stdout: out.stream })).toBe(0);
    const payload = JSON.parse(out.text());
    expect(payload.applied[0].at).toBe(AT);
    expect(JSON.parse(readFileSync(join(root, LEDGER_PATH), 'utf8'))[0].at).toBe(AT);
  });

  it('--applied writes to a custom ledger path and leaves the default ledger untouched', async () => {
    const { root, eventsPath } = makeRoot({
      records: [unit('a', 'discovered')],
      applied: [],
      events: promoteEvents()
    });
    const out = captureStdout();
    expect(await run(['--events', eventsPath, '--write', '--applied', 'data/custom-applied.json', '--json'], {
      root,
      stdout: out.stream
    })).toBe(0);
    const payload = JSON.parse(out.text());
    expect(payload).toMatchObject({ applied_path: 'data/custom-applied.json', wrote: true, applied_count: 1 });
    expect(existsSync(join(root, 'data/custom-applied.json'))).toBe(true);
    expect(JSON.parse(readFileSync(join(root, 'data/custom-applied.json'), 'utf8'))).toHaveLength(1);
    expect(JSON.parse(readFileSync(join(root, LEDGER_PATH), 'utf8'))).toEqual([]);
  });

  it('treats a missing ledger file as empty, and only creates it on --write with new entries', async () => {
    const { root, eventsPath } = makeRoot({
      records: [unit('a', 'discovered')],
      applied: null,
      events: promoteEvents()
    });
    expect(existsSync(join(root, LEDGER_PATH))).toBe(false);
    await expect(loadAppliedLog(LEDGER_PATH, root)).resolves.toEqual([]);

    const dryOut = captureStdout();
    expect(await run(['--events', eventsPath, '--json'], { root, stdout: dryOut.stream })).toBe(0);
    expect(JSON.parse(dryOut.text())).toMatchObject({ dry_run: true, wrote: false, applied_count: 1, log: [] });
    expect(existsSync(join(root, LEDGER_PATH))).toBe(false);

    const writeOut = captureStdout();
    expect(await run(['--events', eventsPath, '--write', '--json'], { root, stdout: writeOut.stream })).toBe(0);
    const payload = JSON.parse(writeOut.text());
    expect(payload).toMatchObject({ wrote: true, applied_count: 1, log: [expect.objectContaining({ asset_id: 'a' })] });
    expect(existsSync(join(root, LEDGER_PATH))).toBe(true);
    expect(JSON.parse(readFileSync(join(root, LEDGER_PATH), 'utf8'))).toHaveLength(1);
  });

  it('does not create a missing ledger on --write when there is nothing to apply', async () => {
    const { root, eventsPath } = makeRoot({
      records: [unit('a', 'discovered')],
      applied: null,
      events: []
    });
    const out = captureStdout();
    expect(await run(['--events', eventsPath, '--write', '--json'], { root, stdout: out.stream })).toBe(0);
    expect(JSON.parse(out.text())).toMatchObject({ wrote: false, applied_count: 0, log: [] });
    expect(existsSync(join(root, LEDGER_PATH))).toBe(false);
  });

  it('reads { applied: [...] } ledgers and rejects malformed JSON', async () => {
    const { root } = makeRoot({ records: [] });
    const entry = {
      at: AT,
      asset_id: 'a',
      from: 'discovered',
      to: 'validated',
      action: 'promote',
      reason: 'earlier',
      evidence: []
    };
    writeFileSync(join(root, LEDGER_PATH), JSON.stringify({ applied: [entry] }) + '\n');
    await expect(loadAppliedLog(LEDGER_PATH, root)).resolves.toEqual([entry]);

    writeFileSync(join(root, LEDGER_PATH), '{not json\n');
    await expect(loadAppliedLog(LEDGER_PATH, root)).rejects.toThrow();
  });

  it('--api fetches reuse events from <api>/api/reuse-events', async () => {
    const { root } = makeRoot({ records: [unit('a', 'discovered')], applied: [] });
    const urls = [];
    const fetchImpl = async (url) => {
      urls.push(url);
      return { json: async () => ({ ok: true, events: promoteEvents() }) };
    };

    const out = captureStdout();
    expect(await run(['--api', 'https://example.test/', '--json'], {
      root,
      stdout: out.stream,
      fetchImpl
    })).toBe(0);
    const payload = JSON.parse(out.text());
    expect(payload).toMatchObject({
      dry_run: true,
      events_count: 3,
      proposals_count: 1,
      applied_count: 1,
      skipped_count: 0,
      log: []
    });
    expect(payload.applied[0]).toMatchObject({ asset_id: 'a', action: 'promote' });
    expect(urls).toEqual(['https://example.test/api/reuse-events']);
  });

  it('--events also accepts a { events: [...] } wrapper', async () => {
    const { root, eventsPath } = makeRoot({
      records: [unit('a', 'discovered')],
      applied: [],
      events: promoteEvents(),
      wrapEvents: true
    });
    const out = captureStdout();
    expect(await run(['--events', eventsPath, '--json'], { root, stdout: out.stream })).toBe(0);
    expect(JSON.parse(out.text())).toMatchObject({ events_count: 3, proposals_count: 1, applied_count: 1 });
  });
});

// 最小内存 KV：键形状与线上一致（reuse:<at>:<asset_id>）。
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
function createContext({ path = 'selection', method = 'GET', env = {} } = {}) {
  clientNumber += 1;
  const request = new Request(`https://example.test/api/${path}`, {
    method,
    headers: { 'CF-Connecting-IP': `10.9.${Math.floor(clientNumber / 250)}.${(clientNumber % 250) + 1}` }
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

describe('/api/selection apply-ledger readback', () => {
  it('reports the applied ledger fields honestly when KV is empty (0 proposals -> 0 applied)', async () => {
    const { response, payload } = await invoke({ path: 'selection', env: { REUSE_EVENTS: createMockKv([]) } });

    expect(response.status).toBe(200);
    expect(payload).toMatchObject({
      ok: true,
      events_count: 0,
      proposals: [],
      combinations: [],
      unresolved_partners: [],
      unknown_assets: [],
      applied: [],
      applied_count: 0
    });
    expect(Array.isArray(payload.applied)).toBe(true);
    expect(payload.applied).toHaveLength(0);
    expect(payload.applied_count).toBe(0);
  });

  it('answers 503 storage_unbound when the REUSE_EVENTS binding is missing', async () => {
    const { response, payload } = await invoke({ path: 'selection' });

    expect(response.status).toBe(503);
    expect(payload).toMatchObject({ ok: false, error: 'storage_unbound' });
    expect(payload).not.toHaveProperty('proposals');
    expect(payload).not.toHaveProperty('applied');
  });

  it('positive control: proposes a real promotion from KV events and stays read-only (applied still 0)', async () => {
    const events = promoteEvents('ce.general.redline_audit').map((event) => ({ ...event, cost: null }));
    const { response, payload } = await invoke({ path: 'selection', env: { REUSE_EVENTS: createMockKv(events) } });

    expect(response.status).toBe(200);
    expect(payload.events_count).toBe(3);
    expect(payload.proposals).toHaveLength(1);
    expect(payload.proposals[0]).toMatchObject({
      asset_id: 'ce.general.redline_audit',
      from: 'discovered',
      to: 'validated',
      action: 'promote'
    });
    expect(payload.proposals[0].evidence.map((item) => item.caller)).toEqual(['c1', 'c2', 'c1']);
    expect(payload.applied).toEqual([]);
    expect(payload.applied_count).toBe(0);
    expect(payload.thresholds).toMatchObject({
      promote: { min_success: 3, min_callers: 2, min_success_rate: 0.75 },
      demote: { min_total: 3, max_success_rate: 0.5 },
      retire: { trailing_non_success: 3 }
    });
  });

  it('is read-only: POST /api/selection is not routed', async () => {
    const { response, payload } = await invoke({
      path: 'selection',
      method: 'POST',
      env: { REUSE_EVENTS: createMockKv([]) }
    });

    expect(response.status).toBe(404);
    expect(payload).toMatchObject({ ok: false, error: 'not_found' });
  });

  it('advertises /api/selection in health', async () => {
    const { response, payload } = await invoke({ path: 'health' });

    expect(response.status).toBe(200);
    expect(payload.endpoints).toContain('/api/selection');
  });

  it('with a non-empty ledger (mocked module), returns applied entries and applies the state override', async () => {
    vi.resetModules();
    vi.doMock('../data/selection-applied.json', () => ({
      default: [{
        at: AT,
        asset_id: 'ce.general.redline_audit',
        from: 'discovered',
        to: 'validated',
        action: 'promote',
        reason: 'fixture',
        evidence: []
      }]
    }));
    try {
      const { onRequest: mockedOnRequest } = await import('../functions/api/[[path]].js');
      const events = promoteEvents('ce.general.redline_audit').map((event) => ({ ...event, cost: null }));
      const response = await mockedOnRequest(createContext({
        path: 'selection',
        env: { REUSE_EVENTS: createMockKv(events) }
      }));
      const payload = await response.json();

      expect(response.status).toBe(200);
      expect(payload.applied_count).toBe(1);
      expect(payload.applied).toHaveLength(1);
      expect(payload.applied[0]).toMatchObject({
        asset_id: 'ce.general.redline_audit',
        to: 'validated'
      });
      // The ledger override puts the unit in validated, so the same 3 success
      // events that produce a promote proposal on raw catalog data produce none here.
      expect(payload.events_count).toBe(3);
      expect(payload.proposals).toEqual([]);
    } finally {
      vi.doUnmock('../data/selection-applied.json');
      vi.resetModules();
    }
  });
});
