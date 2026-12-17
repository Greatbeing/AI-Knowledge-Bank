#!/usr/bin/env node
/**
 * 分层导入 compute-recycling 资产（IAS v0.1 -> capability-manifest 外层）。
 * A 可见层：tested + general（正式上架）；B 候选层：draft 写作原子（默认不露出）；
 * C 排除层：retired 不导入。缺字段如实标记，不生成填充。
 * 用法：node scripts/import-compute-recycling.mjs [--assets ../ire/assets]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const args = process.argv.slice(2);
const assetsDir = resolve(ROOT, args[args.indexOf('--assets') + 1] || '../ire/assets');

function convert(a, layer) {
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
  return rec;
}

const writing = JSON.parse(readFileSync(join(assetsDir, 'writing-engines.json'), 'utf8')).assets;
const general = JSON.parse(readFileSync(join(assetsDir, 'general.json'), 'utf8')).assets;
const visible = [], candidates = [];
let excluded = 0;
for (const a of writing) {
  if (a.lifecycle === 'retired') { excluded += 1; continue; }
  (a.lifecycle === 'tested' ? visible : candidates).push(convert(a, a.lifecycle === 'tested' ? 'A' : 'B'));
}
for (const a of general) visible.push(convert(a, 'A'));

const out = {
  schema_version: '1.1',
  purpose: 'Layered import from compute-recycling: A visible (tested+general), B candidates (draft, hidden by default), C retired excluded.',
  counts: { visible: visible.length, candidates: candidates.length, excluded_retired: excluded },
  visible: visible.sort((x, y) => x.id.localeCompare(y.id)),
  candidates: candidates.sort((x, y) => x.id.localeCompare(y.id))
};
writeFileSync(join(ROOT, 'data/compute-recycling.json'), JSON.stringify(out, null, 2) + '\n');
console.log(JSON.stringify(out.counts));
