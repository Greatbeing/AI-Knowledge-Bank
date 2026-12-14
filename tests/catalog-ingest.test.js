import { describe, expect, it } from 'vitest';
import { ingestRecords } from '../scripts/catalog-ingest.mjs';

const baseRecord = {
  schema_version: '1.0',
  id: 'we.engine.test-engine',
  name: 'Test Engine',
  kind: 'engine',
  vault: 'tools',
  description: 'A test engine with a sufficiently detailed description.',
  summary: 'Test engine summary',
  tags: ['writing'],
  languages: ['zh', 'en'],
  relationships: [{ type: 'contains', target_id: 'we.atom.test' }],
  source: {
    repository: 'Greatbeing/writing-engines',
    path: 'engines/test/SKILL.md',
    ref: 'main',
    commit_sha: 'a'.repeat(40),
    blob_sha: 'b'.repeat(40),
    url: 'https://github.com/Greatbeing/writing-engines/blob/main/engines/test/SKILL.md',
    license: 'unknown',
    license_status: 'review_required'
  },
  lifecycle: 'parsed',
  maturity: 'draft',
  verification: { status: 'unverified', method: 'Read-only source parsing.' },
  content_hash: 'c'.repeat(64)
};

describe('catalog ingestion gate', () => {
  it('projects valid manifest records and measures the payload', () => {
    const summary = ingestRecords([baseRecord, { ...baseRecord, id: 'we.engine.second' }]);

    expect(summary.total).toBe(2);
    expect(summary.projected).toBe(2);
    expect(summary.issues).toEqual([]);
    expect(summary.byKind).toEqual({ engine: 2 });
    expect(summary.byVault).toEqual({ tool: 2 });
    expect(summary.verification).toEqual({ unverified: 2 });
    expect(summary.payloadBytes).toBeGreaterThan(0);
    expect(summary.payloadGzipBytes).toBeGreaterThan(0);
    expect(summary.averageItemBytes).toBeGreaterThan(0);
  });

  it('reports schema-invalid records instead of projecting them', () => {
    const summary = ingestRecords([{ id: 'broken', name: 'Broken' }]);

    expect(summary.total).toBe(1);
    expect(summary.projected).toBe(0);
    expect(summary.issues).toHaveLength(1);
    expect(summary.issues[0]).toMatchObject({ id: 'broken', code: 'schema_invalid' });
    expect(summary.issues[0].errors.length).toBeGreaterThan(0);
  });

  it('flags records whose title collapses to an empty string', () => {
    const summary = ingestRecords([{ ...baseRecord, name: '   ' }]);

    expect(summary.projected).toBe(1);
    expect(summary.issues).toEqual([{ id: 'we.engine.test-engine', code: 'title_missing' }]);
  });
});
