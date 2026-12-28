import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  convert,
  deriveInputs,
  deriveOutputs
} from '../scripts/import-compute-recycling.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const snapshot = JSON.parse(readFileSync(resolve(ROOT, 'data/compute-recycling.json'), 'utf8'));

const asset = (overrides = {}) => ({
  id: 'ce.demo.a1',
  name: '示例能力',
  capability: { summary: '示例摘要' },
  procedure: ['第一步'],
  tags: ['demo'],
  family: '示例族',
  lifecycle: 'tested',
  implementation: { type: 'prompt', ref: 'demo' },
  provenance: { source_ref: 'demo', source_version: 'v1', license: 'MIT' },
  ...overrides
});

describe('inputs / outputs derived from upstream manifest fields', () => {
  it('derives inputs / outputs for the 4 ce.general.* units and leaves the 22 writing atoms null', () => {
    const withInputs = snapshot.visible.filter((r) => Array.isArray(r.inputs) && r.inputs.length > 0);
    const withOutputs = snapshot.visible.filter((r) => Array.isArray(r.outputs) && r.outputs.length > 0);
    expect(withInputs).toHaveLength(4);
    expect(withOutputs).toHaveLength(4);
    for (const record of [...withInputs, ...withOutputs]) {
      expect(record.id.startsWith('ce.general.')).toBe(true);
      for (const item of [...record.inputs, ...record.outputs]) {
        expect(typeof item.name).toBe('string');
        expect(item.name.length).toBeGreaterThan(0);
        expect(typeof item.description).toBe('string');
        expect(item.description.length).toBeGreaterThan(0);
      }
    }
    const writing = snapshot.visible.filter((r) => r.id.startsWith('we.'));
    expect(writing).toHaveLength(22);
    for (const record of writing) {
      // 上游未声明 → null（不编造）
      expect(record.inputs).toBeNull();
      expect(record.outputs).toBeNull();
    }
  });

  it('copies upstream keys and type strings verbatim', () => {
    const record = snapshot.visible.find((r) => r.id === 'ce.general.claim_decomposition');
    expect(record.inputs).toEqual([{ name: 'text', description: 'string' }]);
    expect(record.outputs).toEqual([{ name: 'claims', description: 'list[{id, text, type, premises}]' }]);
  });

  it('returns null for missing, non-object, array or empty upstream inputs / outputs', () => {
    expect(deriveInputs(asset())).toBeNull();
    expect(deriveInputs(asset({ inputs: {} }))).toBeNull();
    expect(deriveInputs(asset({ inputs: ['x'] }))).toBeNull();
    expect(deriveInputs(asset({ inputs: { text: 'string' } }))).toEqual([{ name: 'text', description: 'string' }]);
    expect(deriveOutputs(asset())).toBeNull();
    expect(deriveOutputs(asset({ outputs: { '': 'string', ok: '' } }))).toBeNull();
    expect(deriveOutputs(asset({ outputs: { claims: 'list' } }))).toEqual([{ name: 'claims', description: 'list' }]);
    expect(deriveInputs(null)).toBeNull();
  });

  it('writes inputs / outputs for the visible layer only and keeps content_hash untouched', () => {
    const visible = convert(asset({ inputs: { text: 'string' }, outputs: { claims: 'list' } }), 'A');
    expect(visible.inputs).toEqual([{ name: 'text', description: 'string' }]);
    expect(visible.outputs).toEqual([{ name: 'claims', description: 'list' }]);
    const withoutFields = { ...visible };
    delete withoutFields.inputs;
    delete withoutFields.outputs;
    delete withoutFields.requirements;
    const recomputed = createHash('sha256')
      .update(JSON.stringify({ ...withoutFields, content_hash: undefined }))
      .digest('hex');
    expect(visible.content_hash).toBe(recomputed);
    const candidate = convert(asset({ inputs: { text: 'string' } }), 'B');
    expect(Object.hasOwn(candidate, 'inputs')).toBe(false);
    for (const record of snapshot.candidates) {
      expect(Object.hasOwn(record, 'inputs')).toBe(false);
      expect(Object.hasOwn(record, 'outputs')).toBe(false);
    }
  });
});
