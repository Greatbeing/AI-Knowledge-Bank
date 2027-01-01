#!/usr/bin/env node
/**
 * 进化度量报告 —— 读目录快照 + 复用事件，输出复用率 / 组合增益 / 资产半衰期。
 *
 * 计算在 lib/metrics.mjs（纯函数）。本脚本只负责「取数据 → 打印」：
 * 目录读本地 data/catalog.local.json，事件默认从线上 GET /api/reuse-events 读，
 * 也可以用 --events <file> 离线读（写测试 / 复算用）。
 *
 * 用法：
 *   node scripts/metrics.mjs --json                      # 机器可读
 *   node scripts/metrics.mjs                             # 人类可读
 *   node scripts/metrics.mjs --api https://aiknowledgebank.pages.dev
 *   node scripts/metrics.mjs --events events.json --json # 离线
 *
 * 注意：只读，不写回 data/catalog.local.json。没有数据就如实为空（0 / null），不编造。
 */
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { evaluateMetrics } from '../lib/metrics.mjs';

export const DEFAULT_API = 'https://aiknowledgebank.pages.dev';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');

const USAGE = `用法：
  node scripts/metrics.mjs [--json] [--api <url>] [--events <file>]

选项：
  --json            输出 evaluateMetrics 的 JSON（含 reuse / combination_gain / half_life）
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

function formatRate(rate) {
  return rate === null || rate === undefined ? '无数据' : `${rate}`;
}

function formatReport(report) {
  const reuse = report.reuse;
  const lines = [];
  lines.push(`度量报告 · 复用事件 ${report.events_count} 条 · 能力单元 ${report.units_total} 条`);
  lines.push(`假设：${JSON.stringify(report.assumptions)}`);
  if (report.buckets) {
    const labels = { self: '自有 self', imported: '外部 imported' };
    for (const name of ['self', 'imported']) {
      const bucket = report.buckets[name];
      const bucketReuse = bucket.reuse;
      lines.push(`分桶 ${labels[name]}：能力单元 ${bucket.units_total} 条，复用事件 ${bucket.events_count} 条，`
        + `复用率 ${bucketReuse.used_assets}/${bucket.units_total} = ${bucketReuse.coverage}（每单元事件 ${bucketReuse.events_per_unit}）`);
    }
  }
  lines.push(`复用率：${reuse.used_assets}/${report.units_total} = ${reuse.coverage}（每单元事件 ${reuse.events_per_unit}）`);
  lines.push(`  结果：success ${reuse.success} / fail ${reuse.fail} / abandoned ${reuse.abandoned}`
    + `，成功率 ${formatRate(reuse.success_rate)}，callers ${reuse.callers}`);
  if (reuse.by_asset.length) {
    lines.push('  按资产：');
    for (const row of reuse.by_asset) {
      lines.push(`    ${row.asset_id}: ${row.total} 条（success ${row.success} / fail ${row.fail} / abandoned ${row.abandoned}）`);
    }
  }
  if (report.combination_gain === null) {
    lines.push('组合增益：无数据（需要同时有组合与单用事件才能比较，不编造）');
  } else {
    const gain = report.combination_gain;
    lines.push(`组合增益：组合 ${gain.combined_events} 条（成功率 ${gain.combined_success_rate}）`
      + ` vs 单用 ${gain.solo_events} 条（成功率 ${gain.solo_success_rate}）→ 差 ${gain.gain}`);
    lines.push(`  组合对：${gain.pairs.length} 条`);
  }
  if (report.half_life === null) {
    lines.push('半衰期：无数据（没有带可解析时间的事件）');
  } else {
    const hl = report.half_life;
    lines.push(`半衰期：证据半衰期假设 ${hl.assumption_days} 天（权重 0.5^(age_days/${hl.assumption_days})）`);
    lines.push(`  as_of ${hl.as_of}，decayed_events ${hl.decayed_events}，decayed_success ${hl.decayed_success}`);
    lines.push(`  measured_days ${hl.measured_days === null ? 'null（事件不含状态变更记录）' : hl.measured_days}`);
    for (const asset of hl.assets) {
      lines.push(`  ${asset.asset_id}: events ${asset.events}，success ${asset.success}，`
        + `age ${asset.age_days} 天，weight ${asset.weight}，decayed_events ${asset.decayed_events}`);
    }
  }
  lines.push(`不在目录里的 asset：${report.unknown_assets.length} 个`
    + (report.unknown_assets.length ? ` — ${report.unknown_assets.join(', ')}` : ''));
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
  const report = evaluateMetrics(units, events);
  stdout.write((args.json ? JSON.stringify(report, null, 2) : formatReport(report)) + '\n');
  return 0;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  run(process.argv.slice(2)).then((code) => process.exit(code)).catch((err) => {
    process.stderr.write(String(err && err.message ? err.message : err) + '\n');
    process.exit(1);
  });
}
