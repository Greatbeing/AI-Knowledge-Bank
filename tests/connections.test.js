import { describe, expect, it } from 'vitest';
import {
  CONNECTION_TYPES,
  commonPrefixLength,
  coUseEdges,
  degreeTable,
  deriveConnections,
  familyTokens
} from '../lib/connections.mjs';

function unit(id, name, description = '', summary = '') {
  return { id, name, description, summary };
}

describe('connection helpers', () => {
  it('strips the skill-<org>- prefix into family tokens', () => {
    expect(familyTokens('skill-github-adobe-after-effects-scripting')).toEqual(['adobe', 'after', 'effects', 'scripting']);
    expect(familyTokens('plain')).toEqual(['plain']);
  });

  it('counts the common prefix length', () => {
    expect(commonPrefixLength(['a', 'b', 'c'], ['a', 'b', 'x'])).toBe(2);
    expect(commonPrefixLength(['a'], ['b'])).toBe(0);
  });

  it('exposes the six connection types', () => {
    expect(CONNECTION_TYPES).toEqual(['reference', 'sibling', 'niche', 'substitute', 'bridge', 'co_use']);
  });
});

describe('deriveConnections', () => {
  it('adds a directed reference edge when a description names another hyphenated skill', () => {
    const units = [
      unit('skill-x-alpha-tool', 'alpha-tool', 'use alpha-tool then beta-tool for pipelines'),
      unit('skill-x-beta-tool', 'beta-tool', 'beta step')
    ];
    const report = deriveConnections(units, []);
    const ref = report.edges.filter((e) => e.type === 'reference');
    expect(ref).toHaveLength(1);
    expect(ref[0].a).toBe('skill-x-alpha-tool');
    expect(ref[0].b).toBe('skill-x-beta-tool');
    expect(ref[0].grade).toBe('medium');
    expect(ref[0].evidence.field).toBe('description');
    expect(ref[0].evidence.snippet).toContain('alpha-tool');
    expect(report.by_type.reference).toBe(1);
  });

  it('ignores single-word names (they collide with ordinary words) and self mentions', () => {
    const units = [
      unit('skill-x-refactor', 'refactor', 'refactor the code, diagnose issues, take a screenshot'),
      unit('skill-x-diagnose', 'diagnose', 'diagnose the bug'),
      unit('skill-x-screenshot', 'screenshot', 'capture a screenshot')
    ];
    const report = deriveConnections(units, []);
    expect(report.edges.filter((e) => e.type === 'reference')).toHaveLength(0);
  });

  it('adds a sibling edge for same-family names', () => {
    const units = [
      unit('skill-g-adobe-after-effects-integrations', 'adobe-after-effects-integrations', 'x'),
      unit('skill-g-adobe-after-effects-scripting', 'adobe-after-effects-scripting', 'y'),
      unit('skill-g-unrelated', 'unrelated', 'z')
    ];
    const report = deriveConnections(units, []);
    const sib = report.edges.filter((e) => e.type === 'sibling');
    expect(sib).toHaveLength(1);
    expect([sib[0].a, sib[0].b]).toEqual(['skill-g-adobe-after-effects-integrations', 'skill-g-adobe-after-effects-scripting']);
    expect(sib[0].evidence.shared_prefix).toBe('adobe-after-effects');
    expect(sib[0].grade).toBe('weak');
  });

  it('derives co_use edges from reuse events (and 0 without events)', () => {
    const units = [unit('a', 'a', ''), unit('b', 'b', ''), unit('c', 'c', '')];
    const events = [{ asset_id: 'a', partners: ['b', 'zzz'], result: 'success', caller: 't', at: '2026-12-29T00:00:00Z' }];
    expect(deriveConnections(units, []).by_type.co_use).toBe(0);
    const report = deriveConnections(units, events);
    expect(report.by_type.co_use).toBe(1);
    const edge = report.edges.find((e) => e.type === 'co_use');
    expect(edge.a).toBe('a');
    expect(edge.b).toBe('b');
    expect(edge.grade).toBe('strong');
    expect(edge.evidence.co_use).toBe(1);
  });

  it('merges extra skillseco edges and skips unknown ids', () => {
    const units = [unit('a', 'a', ''), unit('b', 'b', '')];
    const extra = [
      { type: 'niche', a: 'a', b: 'b', weight: 0.87, grade: 'medium', basis: 'sim 0.870' },
      { type: 'niche', a: 'a', b: 'ghost', weight: 0.9, grade: 'medium', basis: 'x' },
      { type: 'bogus', a: 'a', b: 'b', weight: 1, grade: 'weak', basis: 'x' }
    ];
    const report = deriveConnections(units, [], extra);
    expect(report.edge_count).toBe(1);
    expect(report.by_type.niche).toBe(1);
    expect(report.edges[0].weight).toBe(0.87);
  });

  it('is deterministic: same input → identical report', () => {
    const units = [
      unit('skill-x-alpha-tool', 'alpha-tool', 'uses beta-tool'),
      unit('skill-x-beta-tool', 'beta-tool', ''),
      unit('skill-x-beta-gamma', 'beta-gamma', '')
    ];
    expect(JSON.stringify(deriveConnections(units, []))).toBe(JSON.stringify(deriveConnections(units, [])));
  });

  it('degreeTable counts every edge type', () => {
    const units = [unit('a', 'a', ''), unit('b', 'b', ''), unit('c', 'c', '')];
    const report = deriveConnections(units, [], [{ type: 'niche', a: 'a', b: 'b', weight: 0.5, grade: 'medium', basis: '' }]);
    const degrees = degreeTable(report);
    const row = degrees.find((d) => d.id === 'a');
    expect(row.degree).toBe(1);
    expect(row.by_type.niche).toBe(1);
  });
});

describe('coUseEdges', () => {
  it('returns [] without events', () => {
    expect(coUseEdges([], ['a', 'b'])).toEqual([]);
  });
});
