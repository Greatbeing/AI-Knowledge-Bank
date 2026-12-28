#!/usr/bin/env node
/**
 * 复用事件客户端 —— 让「真实使用」第一次能写进账本。
 *
 * 复用事件是只追加的：asset_id / partners / result / cost / caller / at。
 * 它记录「谁，在什么时候，和什么组合，用了哪条能力，结果如何」。
 * 不是阅读、不是点赞：只有真的用过，才写一条。
 *
 * 用法：
 *   node scripts/reuse-event.mjs --asset kb-cite-or-drop --result success --caller alma
 *   node scripts/reuse-event.mjs --asset we.luxun.a1 --result success --partners kb-cite-or-drop --cost 0.02
 *   node scripts/reuse-event.mjs --list        # 列出已记录的事件
 *   node scripts/reuse-event.mjs --summary     # 按资产汇总（条数 / 成功 / 失败 / 放弃）
 *
 * 选项：--api <url> 默认 https://aiknowledgebank.pages.dev
 * 写入需环境变量 REUSE_WRITE_KEY（与服务端共享密钥一致）；--list/--summary 只读，无需密钥。
 */
import { pathToFileURL } from 'node:url';

export const RESULTS = ['success', 'fail', 'abandoned'];
export const DEFAULT_API = 'https://aiknowledgebank.pages.dev';

/** 校验并规范化一条复用事件（纯函数，可单测）。 */
export function buildEvent(input = {}) {
  const asset_id = String(input.asset_id ?? '').trim();
  const result = String(input.result ?? '').trim();
  if (!asset_id) throw new Error('asset_id is required');
  if (!RESULTS.includes(result)) throw new Error(`result must be one of ${RESULTS.join('|')}`);
  const partners = Array.isArray(input.partners)
    ? input.partners.map(String).filter(Boolean)
    : String(input.partners ?? '').split(',').map((s) => s.trim()).filter(Boolean);
  const cost = input.cost === undefined || input.cost === null || input.cost === '' ? null : Number(input.cost);
  if (cost !== null && !Number.isFinite(cost)) throw new Error('cost must be a number');
  return { asset_id, partners, result, cost, caller: input.caller ? String(input.caller) : null };
}

/** 按资产汇总事件（纯函数，可单测）。 */
export function summarizeEvents(events = []) {
  const byAsset = new Map();
  for (const e of events) {
    if (!e || !e.asset_id) continue;
    let row = byAsset.get(e.asset_id);
    if (!row) {
      row = { asset_id: e.asset_id, total: 0, success: 0, fail: 0, abandoned: 0 };
      byAsset.set(e.asset_id, row);
    }
    row.total += 1;
    if (row[e.result] !== undefined) row[e.result] += 1;
  }
  return [...byAsset.values()].sort((a, b) => b.total - a.total || a.asset_id.localeCompare(b.asset_id));
}

export function parseArgs(argv = []) {
  const out = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const a = argv[i];
    if (!a.startsWith('--')) { out._.push(a); continue; }
    const key = a.slice(2);
    if (key === 'list' || key === 'summary' || key === 'help') { out[key] = true; continue; }
    out[key] = argv[i + 1];
    i += 1;
  }
  return out;
}

const USAGE = `用法：
  node scripts/reuse-event.mjs --asset <id> --result success|fail|abandoned [--partners a,b] [--cost n] [--caller name] [--api url]
  node scripts/reuse-event.mjs --list [--api url]
  node scripts/reuse-event.mjs --summary [--api url]`;

export async function run(argv, fetchImpl = fetch) {
  const args = parseArgs(argv);
  const api = String(args.api || DEFAULT_API).replace(/\/$/, '');

  if (args.help || (!args.list && !args.summary && !args.asset)) {
    process.stdout.write(USAGE + '\n');
    return args.help ? 0 : 1;
  }

  if (args.list || args.summary) {
    const res = await fetchImpl(`${api}/api/reuse-events`);
    const body = await res.json();
    if (!body.ok) { process.stdout.write(JSON.stringify(body) + '\n'); return 1; }
    if (args.list) { process.stdout.write(JSON.stringify(body.events, null, 2) + '\n'); return 0; }
    const rows = summarizeEvents(body.events);
    process.stdout.write(`复用事件 ${body.count ?? body.events.length} 条，涉及 ${rows.length} 条能力\n`);
    for (const r of rows) {
      process.stdout.write(`  ${r.asset_id}  total ${r.total}  success ${r.success}  fail ${r.fail}  abandoned ${r.abandoned}\n`);
    }
    return 0;
  }

  // The CLI flag is --asset, but the wire field (and buildEvent) is asset_id.
  const event = buildEvent({ ...args, asset_id: args.asset_id ?? args.asset });
  const writeKey = process.env.REUSE_WRITE_KEY;
  if (!writeKey) {
    process.stderr.write('REUSE_WRITE_KEY env var is required to record reuse events (reads need no key).\n');
    return 1;
  }
  const res = await fetchImpl(`${api}/api/reuse-events`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-Reuse-Write-Key': writeKey },
    body: JSON.stringify(event)
  });
  const body = await res.json();
  process.stdout.write(JSON.stringify(body, null, 2) + '\n');
  return res.ok && body.ok ? 0 : 1;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  run(process.argv.slice(2)).then((code) => process.exit(code)).catch((err) => {
    process.stderr.write(String(err && err.message ? err.message : err) + '\n');
    process.exit(1);
  });
}
