import { describe, expect, it } from 'vitest';
import {
  buildCapabilityUnits,
  summarizeUnits,
  unitBucket,
  unitFromManifestRecord,
  unitFromVaultNode,
  unitToNodeRow
} from '../lib/capability-unit.mjs';

const node = () => ({
  id: 'kb-a',
  vault_type: 'knowledge',
  title: '先定验收标准',
  summary: '开工前定义对的标准',
  recommendation_reason: '验收没定之前不选工具',
  scenario_tags: ['验收', '方法'],
  source_refs: ['docs/x.md'],
  language: 'zh',
  status: 'validated',
  created_at: '2026-11-20T00:00:00.000Z'
});

const asset = () => ({
  id: 'we.acheng.a10',
  kind: 'primitive',
  vault: 'tools',
  name: '冷收',
  description: '冷收',
  summary: '冷收',
  tags: ['family:不收的收尾'],
  execution: { steps: ['冷收'], step_count: 1 },
  verification: { status: 'verified', method: 'curated review (compute-recycling)' },
  source: { repo: 'Greatbeing/compute-recycling', path: 'acheng-writing/references/atom-ops.md', license: 'MIT' },
  lifecycle: 'verified',
  quality: { completeness: 0, summary_quality: 'placeholder' },
  version: '0.1.0',
  content_hash: 'b'.repeat(64),
  import_layer: 'A'
});

describe('capability unit (五件套) projection', () => {
  it('projects a vault node with explicit empty blocks instead of fabricating', () => {
    const unit = unitFromVaultNode(node());
    expect(unit.artifact).toEqual({ form: 'method-note', content_hash: null, execution: null });
    expect(unit.contract).toEqual({ inputs: [], outputs: [], requirements: null });
    expect(unit.evidence).toEqual({ verification: { status: 'self-validated', method: 'author' }, quality: null });
    expect(unit.lineage.source).toBeNull();
    expect(unit.lineage.source_refs).toEqual(['docs/x.md']);
    expect(unit.lifecycle.state).toBe('validated');
  });

  it('projects a declared contract from a vault node and keeps it empty when absent', () => {
    const declared = unitFromVaultNode({
      ...node(),
      contract: {
        inputs: [{ name: 'requirement', description: '一段模糊的需求', required: true }],
        outputs: [{ name: 'acceptance_spec', description: '可核的验收标准' }],
        requirements: null
      }
    });
    expect(declared.contract.inputs).toHaveLength(1);
    expect(declared.contract.outputs[0].name).toBe('acceptance_spec');
    expect(declared.contract.requirements).toBeNull();
    expect(unitFromVaultNode(node()).contract).toEqual({ inputs: [], outputs: [], requirements: null });
  });

  it('projects an imported manifest record preserving evidence, lineage and lifecycle', () => {
    const unit = unitFromManifestRecord(asset());
    expect(unit.kind).toBe('primitive');
    expect(unit.vault).toBe('tools');
    expect(unit.artifact.form).toBe('procedure');
    expect(unit.evidence.verification.method).toContain('curated review');
    expect(unit.lineage.source.repo).toBe('Greatbeing/compute-recycling');
    expect(unit.lifecycle.import_layer).toBe('A');
    expect(unit.contract.inputs).toEqual([]);
  });

  it('builds a sorted, de-duplicated catalog and rejects invalid units', () => {
    const units = buildCapabilityUnits({ nodes: [node()], visible: [asset()] });
    expect(units.map((unit) => unit.id)).toEqual(['kb-a', 'we.acheng.a10']);
    expect(() => buildCapabilityUnits({ nodes: [node(), node()] })).toThrow(/重复/);
    expect(() => buildCapabilityUnits({ nodes: [{ ...node(), summary: '' }] })).toThrow(/缺少/);
  });

  it('flattens a unit back into a normalizeNode-compatible row', () => {
    const row = unitToNodeRow(unitFromManifestRecord(asset()));
    expect(row).toMatchObject({ id: 'we.acheng.a10', vault_type: 'tools', title: '冷收', validation_status: 'verified' });
    expect(row.source_refs[0]).toContain('Greatbeing/compute-recycling');
    expect(row.verification.status).toBe('verified');

    const own = unitToNodeRow(unitFromVaultNode(node()));
    expect(own).toMatchObject({ id: 'kb-a', vault_type: 'knowledge', title: '先定验收标准', validation_status: 'self-validated' });
    expect(own.source_refs).toEqual(['docs/x.md']);
  });

  it('summarizes how much of each of the five pieces is actually filled', () => {
    const summary = summarizeUnits([unitFromVaultNode(node()), unitFromManifestRecord(asset())]);
    expect(summary.total).toBe(2);
    expect(summary.verification).toEqual({ 'self-validated': 1, verified: 1 });
    expect(summary.artifact.with_content_hash).toBe(1);
    expect(summary.artifact.with_execution_steps).toBe(1);
    expect(summary.contract.with_inputs).toBe(0);
    expect(summary.evidence.with_quality).toBe(1);
    expect(summary.lineage.with_source).toBe(1);
    expect(summary.lifecycle.with_version).toBe(1);
  });

  it('buckets units by id prefix: self is not skill-*, imported is skill-*', () => {
    expect(unitBucket('tool-failure-review-template')).toBe('self');
    expect(unitBucket('we.acheng.a10')).toBe('self');
    expect(unitBucket('skill-anthropic-pptx')).toBe('imported');
    expect(unitBucket('skill-github-pytest-coverage')).toBe('imported');
  });
});