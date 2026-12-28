import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  PROMPT_RUNTIME,
  convert,
  deriveRequirements
} from '../scripts/import-compute-recycling.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const snapshot = JSON.parse(readFileSync(resolve(ROOT, 'data/compute-recycling.json'), 'utf8'));

const promptAsset = (overrides = {}) => ({
  id: 'we.demo.a1',
  name: '示例原子',
  capability: { summary: '示例摘要' },
  procedure: ['第一步'],
  tags: ['we'],
  family: '示例族',
  lifecycle: 'tested',
  implementation: { type: 'prompt', ref: 'demo/references/atom-ops.md' },
  provenance: { source_ref: 'demo/references/atom-ops.md', source_version: 'v1', license: 'MIT' },
  ...overrides
});

describe('requirements derived from upstream manifest fields', () => {
  it('all 26 visible import records carry a non-empty runtime with array dependencies/environment_variables', () => {
    expect(snapshot.visible).toHaveLength(26);
    for (const record of snapshot.visible) {
      expect(record.requirements, `${record.id} missing requirements`).not.toBeNull();
      expect(typeof record.requirements.runtime).toBe('string');
      expect(record.requirements.runtime.trim().length).toBeGreaterThan(0);
      expect(record.requirements.runtime).toContain('implementation.type=prompt');
      expect(Array.isArray(record.requirements.dependencies)).toBe(true);
      expect(Array.isArray(record.requirements.environment_variables)).toBe(true);
      // 上游 manifest 未声明依赖与环境变量 → 空数组，不编造
      expect(record.requirements.dependencies).toEqual([]);
      expect(record.requirements.environment_variables).toEqual([]);
    }
  });

  it('appends upstream preconditions to runtime for the 4 general units only', () => {
    const withPre = snapshot.visible.filter((r) => r.requirements.runtime.includes('；上游前置条件：'));
    expect(withPre).toHaveLength(4);
    for (const record of withPre) {
      expect(record.id.startsWith('ce.general.')).toBe(true);
      expect(record.requirements.runtime.startsWith(`${PROMPT_RUNTIME}；上游前置条件：`)).toBe(true);
      // 「；上游前置条件：」之后必须仍有内容（不是空壳）
      const tail = record.requirements.runtime.split('；上游前置条件：')[1];
      expect(tail.trim().length).toBeGreaterThan(0);
    }
    const writingVisible = snapshot.visible.filter((r) => r.id.startsWith('we.'));
    expect(writingVisible).toHaveLength(22);
    for (const record of writingVisible) {
      expect(record.requirements.runtime).toBe(PROMPT_RUNTIME);
    }
  });

  it('derives the prompt runtime and joins non-empty preconditions with 「；」', () => {
    expect(deriveRequirements(promptAsset())).toEqual({
      runtime: PROMPT_RUNTIME,
      dependencies: [],
      environment_variables: []
    });
    expect(deriveRequirements(promptAsset({ preconditions: ['有待分析的文本', '有可引用的证据'] }))).toEqual({
      runtime: `${PROMPT_RUNTIME}；上游前置条件：有待分析的文本；有可引用的证据`,
      dependencies: [],
      environment_variables: []
    });
    // 空数组 / 空字符串不算前置条件
    expect(deriveRequirements(promptAsset({ preconditions: [] })).runtime).toBe(PROMPT_RUNTIME);
    expect(deriveRequirements(promptAsset({ preconditions: [''] })).runtime).toBe(PROMPT_RUNTIME);
  });

  it('returns null when implementation is missing or its type is not prompt', () => {
    const noImpl = promptAsset();
    delete noImpl.implementation;
    expect(deriveRequirements(noImpl)).toBeNull();
    expect(deriveRequirements(promptAsset({ implementation: { type: 'script', ref: 'x.py' } }))).toBeNull();
    expect(deriveRequirements(promptAsset({ implementation: { type: null } }))).toBeNull();
    expect(deriveRequirements(null)).toBeNull();
    expect(deriveRequirements(undefined)).toBeNull();
  });

  it('writes requirements for the visible layer only and keeps content_hash untouched', () => {
    const visible = convert(promptAsset(), 'A');
    expect(visible.requirements).not.toBeNull();
    const withoutField = { ...visible };
    delete withoutField.requirements;
    delete withoutField.inputs;
    delete withoutField.outputs;
    // 哈希在写入 requirements 之前算：覆盖的是不含 requirements 的记录
    const recomputed = createHash('sha256')
      .update(JSON.stringify({ ...withoutField, content_hash: undefined }))
      .digest('hex');
    expect(visible.content_hash).toBe(recomputed);
    const candidate = convert(promptAsset(), 'B');
    expect(Object.hasOwn(candidate, 'requirements')).toBe(false);
    for (const record of snapshot.candidates) {
      expect(Object.hasOwn(record, 'requirements')).toBe(false);
    }
  });
});
