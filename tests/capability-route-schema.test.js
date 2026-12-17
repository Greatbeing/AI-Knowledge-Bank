import { readFileSync } from 'node:fs';
import Ajv from 'ajv';
import { describe, expect, it } from 'vitest';

const schema = JSON.parse(readFileSync('schemas/akb.capability-route.schema.json', 'utf8'));
const ajv = new Ajv({ allErrors: true, strict: false });
const validate = ajv.compile(schema);

const sample = {
  schema: 'akb.capability-route/0.1',
  created_at: '2026-12-17T10:00:00.000Z',
  source: {
    site: 'AI Knowledge Bank',
    endpoint: '/api/search',
    snapshot: 'data/catalog.local.json',
    schema_url: 'https://example.test/schema.json'
  },
  task: '模型选型怎么评测',
  route: [
    {
      step: 1,
      layer: 'knowledge',
      label: '知识 · knowledge',
      asset_id: 'kb-numbers-by-code-words-by-model',
      name: '数字由代码算，模型只写字',
      status: 'self-validated',
      summary: '摘要',
      reason: '理由',
      contract: null,
      contract_status: 'unspecified',
      requires_contract_review: true,
      evidence: { verification: { status: 'self-validated' } },
      lineage: { source_refs: [] },
      note: '使用前必须自行确认输入、输出与前置条件。'
    }
  ],
  instruction: '候选路径，未执行；本包不包含执行权限。'
};

describe('capability route schema', () => {
  it('accepts a valid exported capability pack', () => {
    expect(validate(sample)).toBe(true);
  });

  it('rejects a pack with a wrong schema id', () => {
    expect(validate({ ...sample, schema: 'wrong/1' })).toBe(false);
  });

  it('rejects a route item that omits contract review declarations', () => {
    const invalid = {
      ...sample,
      route: [{ ...sample.route[0] }]
    };
    delete invalid.route[0].contract_status;
    expect(validate(invalid)).toBe(false);
  });
});
