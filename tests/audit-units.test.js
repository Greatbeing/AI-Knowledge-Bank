import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { auditCatalog } from '../scripts/audit-units.mjs';

const catalog = JSON.parse(readFileSync('data/catalog.local.json', 'utf8'));
const audit = auditCatalog(catalog);

describe('units audit buckets', () => {
  it('keeps the top-level summary and splits self 35 / imported 581', () => {
    expect(audit.total).toBe(616);
    expect(audit.buckets.self.total).toBe(35);
    expect(audit.buckets.imported.total).toBe(581);
    expect(audit.buckets.self.total + audit.buckets.imported.total).toBe(audit.total);
  });

  it('gives each bucket the same shape as the top-level summary', () => {
    const topKeys = Object.keys(audit).filter((key) => key !== 'buckets').sort();
    expect(Object.keys(audit.buckets.self).sort()).toEqual(topKeys);
    expect(Object.keys(audit.buckets.imported).sort()).toEqual(topKeys);
  });

  it('reports contract coverage by bucket: 13/35 self, 0/581 imported, 13/616 overall', () => {
    expect(audit.contract.with_inputs).toBe(13);
    expect(audit.contract.with_outputs).toBe(13);
    expect(audit.contract.with_requirements).toBe(35);
    expect(audit.buckets.self.contract).toEqual({ with_inputs: 13, with_outputs: 13, with_requirements: 35 });
    expect(audit.buckets.imported.contract).toEqual({ with_inputs: 0, with_outputs: 0, with_requirements: 0 });
  });

  it('puts every id prefix on the right side', () => {
    const units = [
      { id: 'tool-failure-review-template' },
      { id: 'skill-anthropic-pptx' }
    ];
    const split = auditCatalog({ records: units });
    expect(split.total).toBe(2);
    expect(split.buckets.self.total).toBe(1);
    expect(split.buckets.imported.total).toBe(1);
    expect(split.buckets.self.verification).toEqual({ unknown: 1 });
    expect(split.buckets.imported.verification).toEqual({ unknown: 1 });
  });
});
