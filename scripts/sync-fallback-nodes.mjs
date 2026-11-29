#!/usr/bin/env node
/**
 * 同步脚本：data/db.json（唯一数据源）→ functions/api/[[path]].js 的 FALLBACK_NODES。
 *
 * 线上 API 在没有配置 Supabase 时使用 FALLBACK_NODES 作为只读数据源。
 * 改动知识条目后运行：node scripts/sync-fallback-nodes.mjs
 * 校验是否最新：      node scripts/sync-fallback-nodes.mjs --check
 *
 * 规则：
 * - 排除 draft / rejected；
 * - validation_status 一律标注 self-validated（作者自验），不做分数自评；
 * - 生成文件带指纹注释，CI 可用 --check 防漂移。
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const API_FILE = resolve(ROOT, 'functions/api/[[path]].js');
const DB_FILE = resolve(ROOT, 'data/db.json');
const HEADER = '// 真实方法节点（来源：作者实测沉淀；validation_status=self-validated 表示仅作者自验，无外部复跑）。\n// 生成方式：node scripts/sync-fallback-nodes.mjs（勿手改，运行脚本重新生成）。\n';

function buildBlock(db) {
  const nodes = (db.nodes || [])
    .filter((n) => n.status !== 'draft' && n.status !== 'rejected')
    .map((n) => ({
      id: n.id,
      vault_type: n.vault_type,
      title: n.title,
      summary: n.summary,
      recommendation_reason: n.recommendation_reason || '',
      validation_status: n.status === 'validated' ? 'self-validated' : n.status,
      source_refs: n.source_refs || [],
      scenario_tags: n.scenario_tags || [],
      language: n.language || 'zh',
      created_at: n.created_at
    }));
  return `${HEADER}const FALLBACK_NODES = ${JSON.stringify(nodes, null, 2)};\n`;
}

function parseArgs(argv) {
  return { check: argv.includes('--check') };
}

function main() {
  const { check } = parseArgs(process.argv.slice(2));
  const db = JSON.parse(readFileSync(DB_FILE, 'utf8'));
  const block = buildBlock(db).replace(/\n$/, '');

  const src = readFileSync(API_FILE, 'utf8');
  const start = src.indexOf('const FALLBACK_NODES = [');
  const endMarker = '\n];';
  const end = src.indexOf(endMarker, start);
  if (start < 0 || end < 0) {
    process.stderr.write('未找到 FALLBACK_NODES 块，中止。\n');
    process.exitCode = 1;
    return;
  }

  // 现有块包含头注释吗？向前找注释起点
  const commentStart = src.lastIndexOf('// 真实方法节点', start);
  const blockStart = commentStart >= 0 ? commentStart : start;
  const blockEnd = end + endMarker.length;
  const currentBlock = src.slice(blockStart, blockEnd);

  if (check) {
    if (currentBlock === block) {
      process.stdout.write(`fallback 节点已最新（${(db.nodes || []).filter((n) => n.status !== 'draft' && n.status !== 'rejected').length} 条）\n`);
    } else {
      process.stderr.write('fallback 节点与 data/db.json 不一致：请运行 node scripts/sync-fallback-nodes.mjs\n');
      process.exitCode = 1;
    }
    return;
  }

  const next = src.slice(0, blockStart) + block + src.slice(blockEnd);
  writeFileSync(API_FILE, next, 'utf8');
  process.stdout.write('FALLBACK_NODES 已同步为真实节点。\n');
}

main();