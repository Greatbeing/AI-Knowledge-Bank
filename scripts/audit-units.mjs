#!/usr/bin/env node
/**
 * 能力单元五件套填充度审计（只读、零依赖）。
 *
 * 读取 data/catalog.local.json（由 scripts/build-catalog.mjs 生成的能力单元目录），
 * 统计「工件 / 契约 / 证据 / 谱系 / 生命状态」每一件实际有多少条有内容。
 * 用途：写进评审文档、在 CI 里防止把空字段说成已具备。
 *
 * 用法：npm run units:audit   （或 node scripts/audit-units.mjs）
 */
import { readFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { summarizeUnits } from '../lib/capability-unit.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

export function auditCatalog(catalog) {
  const records = Array.isArray(catalog?.records) ? catalog.records : [];
  return summarizeUnits(records);
}

function main() {
  const catalog = JSON.parse(readFileSync(resolve(ROOT, 'data/catalog.local.json'), 'utf8'));
  const summary = auditCatalog(catalog);
  process.stdout.write(JSON.stringify(summary, null, 2) + '\n');
  process.stdout.write('\n五件套填充度（条数 / 总数）：\n');
  const { total } = summary;
  process.stdout.write(`  工件 artifact：有 content_hash ${summary.artifact.with_content_hash}/${total}，有执行步骤 ${summary.artifact.with_execution_steps}/${total}\n`);
  process.stdout.write(`  契约 contract：有 inputs ${summary.contract.with_inputs}/${total}，有 outputs ${summary.contract.with_outputs}/${total}，有 requirements ${summary.contract.with_requirements}/${total}\n`);
  process.stdout.write(`  证据 evidence：有 quality ${summary.evidence.with_quality}/${total}，有 reviewed 记录 ${summary.evidence.with_review_record}/${total}；验证状态 ${JSON.stringify(summary.verification)}\n`);
  process.stdout.write(`  谱系 lineage：有 source ${summary.lineage.with_source}/${total}，有 source_refs ${summary.lineage.with_source_refs}/${total}，有 relationships ${summary.lineage.with_relationships}/${total}\n`);
  process.stdout.write(`  生命状态 lifecycle：有 version ${summary.lifecycle.with_version}/${total}，有日期 ${summary.lifecycle.with_dates}/${total}；状态 ${JSON.stringify(summary.lifecycle.states)}\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main();
}