#!/usr/bin/env node
/**
 * 分层导入 compute-recycling 资产（IAS v0.1 -> capability-manifest 外层）。
 * A 可见层：tested + general（正式上架）；B 候选层：draft 写作原子（默认不露出）；
 * C 排除层：retired 不导入。缺字段如实标记，不生成填充。
 *
 * requirements 推导规则（briefs/2026-12-28-import-requirements.md）：
 * 上游 manifest 里没有 requirements 字段，这里只从上游客观字段推导，不编造。
 *   - runtime 来自上游 implementation.type 与 preconditions：
 *       implementation.type === "prompt" →
 *         「无运行环境要求：prompt 型能力（上游 implementation.type=prompt），由 LLM 按 procedure 执行」；
 *       若该条上游 preconditions 数组非空，在 runtime 末尾追加「；上游前置条件：<用「；」连接>」。
 *   - dependencies / environment_variables 固定为空数组：上游 manifest 未声明任何依赖与环境变量。
 *   - 缺 implementation 或 implementation.type 不是 prompt → requirements 为 null（缺字段如实为空）。
 *   - requirements 只写入 A 可见层（26 条）；B 候选层不在本单范围，保持原样。
 *   - content_hash 在写入 requirements 之前算，只覆盖原有工件字段，既有哈希保持不变。
 *
 * 用法：node scripts/import-compute-recycling.mjs [--assets ../ire/assets]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

/** prompt 型能力（上游 implementation.type=prompt）的 runtime 文案。 */
export const PROMPT_RUNTIME =
  '无运行环境要求：prompt 型能力（上游 implementation.type=prompt），由 LLM 按 procedure 执行';

/**
 * 从上游 manifest 字段推导 requirements。
 * 只读上游已有字段（implementation.type / preconditions），缺就返回 null，不编造。
 */
export function deriveRequirements(a) {
  if (!a || !a.implementation || a.implementation.type !== 'prompt') return null;
  const preconditions = Array.isArray(a.preconditions)
    ? a.preconditions.map(String).filter((item) => item.length > 0)
    : [];
  const runtime = preconditions.length
    ? `${PROMPT_RUNTIME}；上游前置条件：${preconditions.join('；')}`
    : PROMPT_RUNTIME;
  return {
    runtime,
    dependencies: [],
    environment_variables: []
  };
}

export function convert(a, layer) {
  const tested = a.lifecycle === 'tested';
  const summary = a.capability?.summary || a.purpose || a.name;
  const rec = {
    schema_version: '1.1',
    id: a.id,
    name: a.name,
    kind: 'primitive',
    vault: 'tools',
    description: summary,
    summary,
    tags: [...(a.tags || []), `family:${a.family || 'unknown'}`, 'origin:compute-recycling'].sort(),
    execution: { steps: a.procedure || [], step_count: (a.procedure || []).length },
    verification: {
      status: tested ? 'verified' : 'unverified',
      method: tested ? 'curated review (compute-recycling)' : 'none',
      ...(a.reviewed ? { reviewed: a.reviewed } : {})
    },
    source: {
      repo: 'Greatbeing/compute-recycling',
      path: a.provenance?.source_ref || a.implementation?.ref || '',
      commit: a.provenance?.source_version || '',
      license: a.provenance?.license || ''
    },
    lifecycle: tested ? 'verified' : 'discovered',
    version: a.version || '0.1.0',
    quality: {
      completeness: a.completeness ?? null,
      summary_quality: summary === a.name ? 'placeholder' : 'real',
      examples: (a.examples || []).length,
      failure_modes: (a.failure_modes || []).length
    },
    economics: a.economics || {},
    lineage: a.lineage || {},
    import_layer: layer
  };
  rec.content_hash = createHash('sha256').update(JSON.stringify({ ...rec, content_hash: undefined })).digest('hex');
  // requirements 只写入 A 可见层；哈希已在上一步算完，既有 content_hash 不随之变化。
  if (layer === 'A') rec.requirements = deriveRequirements(a);
  return rec;
}

/** 读上游 manifest 目录，产出分层快照对象（纯函数，不写文件）。 */
export function buildSnapshot(assetsDir) {
  const writing = JSON.parse(readFileSync(join(assetsDir, 'writing-engines.json'), 'utf8')).assets;
  const general = JSON.parse(readFileSync(join(assetsDir, 'general.json'), 'utf8')).assets;
  const visible = [], candidates = [];
  let excluded = 0;
  for (const a of writing) {
    if (a.lifecycle === 'retired') { excluded += 1; continue; }
    (a.lifecycle === 'tested' ? visible : candidates).push(convert(a, a.lifecycle === 'tested' ? 'A' : 'B'));
  }
  for (const a of general) visible.push(convert(a, 'A'));
  return {
    schema_version: '1.1',
    purpose: 'Layered import from compute-recycling: A visible (tested+general), B candidates (draft, hidden by default), C retired excluded.',
    counts: { visible: visible.length, candidates: candidates.length, excluded_retired: excluded },
    visible: visible.sort((x, y) => x.id.localeCompare(y.id)),
    candidates: candidates.sort((x, y) => x.id.localeCompare(y.id))
  };
}

function main() {
  const args = process.argv.slice(2);
  const flagIndex = args.indexOf('--assets');
  const assetsDir = resolve(ROOT, (flagIndex >= 0 ? args[flagIndex + 1] : null) || '../ire/assets');
  const out = buildSnapshot(assetsDir);
  writeFileSync(join(ROOT, 'data/compute-recycling.json'), JSON.stringify(out, null, 2) + '\n');
  console.log(JSON.stringify(out.counts));
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}
