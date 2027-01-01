#!/usr/bin/env node
/**
 * 连接层快照 —— 读目录快照，推导能力单元之间的边，写 data/connections.json。
 *
 * 计算在 lib/connections.mjs（纯函数）。本脚本只负责读文件 / 写文件 / --check。
 * 快照是确定性的（不含时间戳）：同一份 catalog.local.json → 同一份 connections.json。
 *
 * 用法：
 *   node scripts/build-connections.mjs            # 生成 data/connections.json
 *   node scripts/build-connections.mjs --check    # 校验产物是否最新（CI 用）
 *   node scripts/build-connections.mjs --json     # 额外打印度数分布
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deriveConnections, degreeTable, CONNECTION_TYPES } from '../lib/connections.mjs';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DEFAULT_INPUT = 'data/catalog.local.json';
const DEFAULT_OUTPUT = 'data/connections.json';
const SKILLSECO_EDGES = 'data/connections-skillseco.json';

export function parseArgs(argv = []) {
  const args = { input: DEFAULT_INPUT, output: DEFAULT_OUTPUT, check: false, json: false };
  for (let i = 0; i < argv.length; i += 1) {
    if (argv[i] === '--input') { args.input = argv[i + 1]; i += 1; }
    else if (argv[i] === '--output') { args.output = argv[i + 1]; i += 1; }
    else if (argv[i] === '--check') args.check = true;
    else if (argv[i] === '--json') args.json = true;
  }
  return args;
}

function summaryLine(report) {
  return CONNECTION_TYPES.map((type) => `${type} ${report.by_type[type]}`).join(' · ');
}

function main() {
  const args = parseArgs(process.argv.slice(2));
  const inputPath = resolve(ROOT, args.input);
  const outputPath = resolve(ROOT, args.output);
  const catalog = JSON.parse(readFileSync(inputPath, 'utf8'));
  const secoPath = resolve(ROOT, SKILLSECO_EDGES);
  const secoEdges = existsSync(secoPath) ? (JSON.parse(readFileSync(secoPath, 'utf8')).edges || []) : [];
  const report = deriveConnections(catalog.records || [], [], secoEdges);
  const serialized = JSON.stringify(report, null, 2) + '\n';

  if (args.check) {
    const current = existsSync(outputPath) ? readFileSync(outputPath, 'utf8') : '';
    if (current !== serialized) {
      process.stderr.write(`connections 不是最新：请运行 node scripts/build-connections.mjs（${args.output}）\n`);
      process.exitCode = 1;
      return;
    }
    process.stdout.write(`connections 已最新：${report.edge_count} 条边（${summaryLine(report)}）\n`);
    return;
  }

  writeFileSync(outputPath, serialized, 'utf8');
  process.stdout.write(`connections 已生成：${args.output}（${report.edge_count} 条边；${summaryLine(report)}）\n`);

  if (args.json) {
    const degrees = degreeTable(report).slice(0, 10);
    process.stdout.write(`${JSON.stringify(degrees, null, 2)}\n`);
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    main();
  } catch (error) {
    process.stderr.write(`connections build failed: ${error.message}\n`);
    process.exitCode = 1;
  }
}
