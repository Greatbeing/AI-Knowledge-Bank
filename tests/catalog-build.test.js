import { describe, expect, it } from 'vitest';
import { buildCatalog } from '../scripts/build-catalog.mjs';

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

describe('read-only capability unit builder (five-piece standard)', () => {
  it('maps a knowledge node into a capability unit with all five components', () => {
    const catalog = buildCatalog({ nodes: [node()] });
    expect(catalog.record_count).toBe(1);
    expect(catalog.unit_version).toBe('1.0');
    const unit = catalog.records[0];

    // 工件 / 契约 / 证据 / 谱系 / 生命状态
    expect(unit).toMatchObject({
      unit_version: '1.0',
      id: 'kb-a',
      kind: 'knowledge',
      vault: 'knowledge',
      name: '先定验收标准',
      summary: '开工前定义对的标准',
      description: '验收没定之前不选工具'
    });
    expect(unit.tags).toEqual(['方法', '验收']);
    expect(unit.artifact).toMatchObject({ form: 'method-note', content_hash: null, execution: null });
    expect(unit.contract).toEqual({ inputs: [], outputs: [], requirements: null });
    expect(unit.evidence.verification).toEqual({ status: 'self-validated', method: 'author' });
    expect(unit.lineage.source_refs).toEqual(['docs/x.md']);
    expect(unit.lifecycle).toMatchObject({ state: 'validated', version: null });
  });

  it('keeps imported manifest fields as evidence/lineage without inventing values', () => {
    const catalog = buildCatalog({ nodes: [] }, { visible: [visibleAsset()], candidates: [{}, {}] });
    const unit = catalog.records[0];

    expect(catalog.candidate_count).toBe(2);
    expect(unit).toMatchObject({ id: 'ce.general.claim_decomposition', kind: 'primitive', vault: 'tools' });
    expect(unit.artifact.execution.steps).toHaveLength(2);
    expect(unit.artifact.content_hash).toBe('a'.repeat(64));
    expect(unit.evidence.verification.status).toBe('verified');
    expect(unit.evidence.quality).toEqual({ completeness: 0 });
    expect(unit.lineage.source.repo).toBe('Greatbeing/compute-recycling');
    expect(unit.lifecycle).toMatchObject({ state: 'verified', version: '0.1.0', import_layer: 'A' });
    // 导入记录没有的契约字段保持为空，不补造
    expect(unit.contract.inputs).toEqual([]);
    expect(unit.contract.requirements).toBeNull();
  });

  it('sorts units by id and excludes drafts/rejected', () => {
    const catalog = buildCatalog({
      nodes: [
        node({ id: 'kb-z', title: 'Z', summary: 's' }),
        node({ id: 'kb-a' }),
        node({ id: 'kb-b', status: 'draft', title: 'B', summary: 's' }),
        node({ id: 'kb-c', status: 'rejected', title: 'C', summary: 's' })
      ]
    });
    expect(catalog.records.map((record) => record.id)).toEqual(['kb-a', 'kb-z']);
  });

  it('rejects duplicate ids and incomplete nodes', () => {
    expect(() => buildCatalog({ nodes: [node(), node()] })).toThrow(/重复/);
    expect(() => buildCatalog({ nodes: [node({ summary: '' })] })).toThrow(/缺少/);
    expect(() => buildCatalog({ nodes: [] }, { visible: [visibleAsset({ id: 'kb-a' })] }, )).not.toThrow();
    expect(() => buildCatalog({ nodes: [node()] }, { visible: [visibleAsset({ id: 'kb-a' })] })).toThrow(/重复/);
  });
});