#!/usr/bin/env node
/**
 * 能力目录构建器（只读、离线、零网络）。
 *
 * 数据源（唯一事实来源）：
 *   data/db.json              —— 作者自有的方法节点（9 条，self-validated）
 *   data/compute-recycling.json —— compute-recycling 的可见层资产（A 层 26 条；B 候选层不进入目录）
 *   data/external-skills.json —— 外部官方 Agent Skills（581 条，id 以 skill- 开头）
 *   data/selection-applied.json —— selection apply 账本（append-only，作为 lifecycle.state override 层；可为空数组）
 * 产物：
 *   data/catalog.local.json   —— 能力单元（Capability Unit）数组（616 条 = 自有 35 + 外部 581），五件套见 docs/SEDIMENTATION.md
 *
 * 用法：
 *   node scripts/build-catalog.mjs             # 生成 data/catalog.local.json
 *   node scripts/build-catalog.mjs --check     # 校验产物是否最新（CI 用）
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCapabilityUnits, CAPABILITY_UNIT_VERSION } from '../lib/capability-unit.mjs';
import { applyLifecycleOverrides } from '../lib/selection-apply.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CATALOG_SCHEMA_VERSION = '2.0';

/**
 * 把自有节点 + 可见层资产合成能力目录。
 * 缺字段如实为空（null / []），不做填充。
 * appliedLog 是 selection apply 账本：asset_id 命中的 unit 用最后一条记录的 to 覆盖 lifecycle.state。
 */
export function buildCatalog(db, recycling = null, appliedLog = [], external = null) {
  const nodes = Array.isArray(db?.nodes) ? db.nodes : [];
  const visible = Array.isArray(recycling?.visible) ? recycling.visible : [];
  const externalRecords = Array.isArray(external?.records) ? external.records : [];
  const records = applyLifecycleOverrides(buildCapabilityUnits({ nodes, visible, external: externalRecords }), appliedLog);
  const catalog = {
    schema_version: CATALOG_SCHEMA_VERSION,
    unit_version: CAPABILITY_UNIT_VERSION,
    purpose: 'Read-only capability units compressed from data/db.json and the compute-recycling visible layer. Missing evidence is null, never invented.',
    record_count: records.length,
    records
  };
  if (recycling) catalog.candidate_count = Array.isArray(recycling.candidates) ? recycling.candidates.length : 0;
  return catalog;
}

function parseArgs(argv) {
  const args = {
    input: 'data/db.json',
    output: 'data/catalog.local.json',
    applied: 'data/selection-applied.json',
    check: false
  };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--input') { args.input = argv[i + 1]; i += 1; }
    else if (argv[i] === '--output') { args.output = argv[i + 1]; i += 1; }
    else if (argv[i] === '--applied') { args.applied = argv[i + 1]; i += 1; }
    else if (argv[i] === '--check') args.check = true;
  }
  return args;
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const inputPath = resolve(ROOT, args.input);
  const outputPath = resolve(ROOT, args.output);
  const crPath = resolve(ROOT, 'data/compute-recycling.json');
  const recycling = existsSync(crPath) ? JSON.parse(readFileSync(crPath, 'utf8')) : null;
  const appliedPath = resolve(ROOT, args.applied);
  const appliedLog = existsSync(appliedPath) ? JSON.parse(readFileSync(appliedPath, 'utf8')) : [];
  const extPath = resolve(ROOT, 'data/external-skills.json');
  const external = existsSync(extPath) ? JSON.parse(readFileSync(extPath, 'utf8')) : null;
  const catalog = buildCatalog(JSON.parse(readFileSync(inputPath, 'utf8')), recycling, appliedLog, external);
  const serialized = JSON.stringify(catalog, null, 2) + '\n';

  if (args.check) {
    const current = existsSync(outputPath) ? readFileSync(outputPath, 'utf8') : '';
    if (current !== serialized) {
      process.stderr.write(`catalog 不是最新：请运行 node scripts/build-catalog.mjs（${args.output}）\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write(`catalog 已最新：${catalog.record_count} 条能力单元\n`);
    return;
  }

  writeFileSync(outputPath, serialized, 'utf8');
  process.stdout.write(`catalog 已生成：${args.output}（${catalog.record_count} 条能力单元）\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`catalog build failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
