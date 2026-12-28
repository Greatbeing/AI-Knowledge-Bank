#!/usr/bin/env node
/**
 * 选择机制报告 —— 读目录快照 + 复用事件，输出带证据的晋升 / 降级 / 淘汰提案与组合建议。
 *
 * 规则与阈值在 lib/selection.mjs（纯函数）。本脚本只负责「取数据 → 打印」：
 * 目录读本地 data/catalog.local.json，事件默认从线上 GET /api/reuse-events 读，
 * 也可以用 --events <file> 离线读（写测试 / 复算用）。
 *
 * 用法：
 *   node scripts/selection.mjs --json                      # 机器可读
 *   node scripts/selection.mjs                             # 人类可读
 *   node scripts/selection.mjs --api https://aiknowledgebank.pages.dev
 *   node scripts/selection.mjs --events events.json --json # 离线
 *
 * 注意：只出建议，不写回 data/catalog.local.json。
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { evaluateSelection } from '../lib/selection.mjs';

export const DEFAULT_API = 'https://aiknowledgebank.pages.dev';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const USAGE = `用法：
  node scripts/selection.mjs [--json] [--api <url>] [--events <file>]

选项：
  --json            输出 evaluateSelection 的 JSON（含 thresholds / proposals / combinations）
  --api <url>       复用事件来源（默认 ${DEFAULT_API}）
  --events <file>   离线读取事件文件（数组，或 { events: [...] }），不联网`;

export function parseArgs(argv = []) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('--')) { out._.push(arg); continue; }
    const key = arg.slice(2);
    if (key === 'json' || key === 'help') { out[key] = true; continue; }
    out[key] = argv[i + 1];
    i += 1;
  }
  return out;
}

/** 读目录快照里的能力单元（data/catalog.local.json 的 records）。 */
export async function loadUnits(root = ROOT) {
  const raw = await readFile(resolve(root, 'data/catalog.local.json'), 'utf8');
  const snapshot = JSON.parse(raw);
  return Array.isArray(snapshot?.records) ? snapshot.records : [];
}

/** 取复用事件：--events 文件优先，否则 GET <api>/api/reuse-events。 */
export async function loadEvents({ eventsPath = null, api = DEFAULT_API, fetchImpl = fetch } = {}) {
  if (eventsPath) {
    const raw = await readFile(resolve(eventsPath), 'utf8');
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) return parsed;
    if (Array.isArray(parsed?.events)) return parsed.events;
    throw new Error('events file must be an array or { events: [...] }');
  }
  const base = String(api || DEFAULT_API).replace(/\/$/, '');
  const response = await fetchImpl(`${base}/api/reuse-events`);
  const body = await response.json();
  if (!body || !body.ok) {
    throw new Error(`reuse-events unavailable: ${JSON.stringify(body)}`);
  }
  return Array.isArray(body.events) ? body.events : [];
}

function formatReport(report) {
  const lines = [];
  lines.push(`选择机制报告 · 复用事件 ${report.events_count} 条`);
  lines.push(`阈值：${JSON.stringify(report.thresholds)}`);
  lines.push(`提案：${report.proposals.length} 条`);
  for (const p of report.proposals) {
    lines.push(`  [${p.action}] ${p.asset_id}: ${p.from} → ${p.to}`);
    lines.push(`    reason: ${p.reason}`);
    lines.push(`    evidence: ${p.evidence.map((e) => `${e.at} ${e.result} ${e.caller ?? '-'}`).join(' | ')}`);
  }
  lines.push(`组合边：${report.combinations.length} 条`);
  for (const c of report.combinations) {
    lines.push(`  ${c.a} + ${c.b}: co_use ${c.co_use} (success ${c.success} / fail ${c.fail} / abandoned ${c.abandoned}) last ${c.last_at}`);
  }
  lines.push(`未解析的 partner（不在目录里，不算边）：${report.unresolved_partners.length} 个`
    + (report.unresolved_partners.length ? ` — ${report.unresolved_partners.join(', ')}` : ''));
  lines.push(`不在目录里的 asset：${report.unknown_assets.length} 个`
    + (report.unknown_assets.length ? ` — ${report.unknown_assets.join(', ')}` : ''));
  if (!report.proposals.length) {
    lines.push('结论：当前证据不足以产生任何提案（没证据就不提案）。');
  }
  return lines.join('\n');
}

export async function run(argv, { fetchImpl = fetch, root = ROOT, stdout = process.stdout } = {}) {
  const args = parseArgs(argv);
  if (args.help) {
    stdout.write(USAGE + '\n');
    return 0;
  }
  const units = await loadUnits(root);
  const events = await loadEvents({ eventsPath: args.events || null, api: args.api || DEFAULT_API, fetchImpl });
  const report = evaluateSelection(units, events);
  stdout.write((args.json ? JSON.stringify(report, null, 2) : formatReport(report)) + '\n');
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  run(process.argv.slice(2)).then((code) => process.exit(code)).catch((err) => {
    process.stderr.write(String(err && err.message ? err.message : err) + '\n');
    process.exit(1);
  });
}
