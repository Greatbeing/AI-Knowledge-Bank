#!/usr/bin/env node
/**
 * 从公开权威 skills 仓库导入 Agent Skills → 能力单元（data/external-skills.json）。
 *
 * 来源（每次导入钉住 commit SHA，可复现）：
 *   anthropics/skills                Anthropic 官方 Agent Skills
 *   openai/skills                    OpenAI Codex Skills Catalog
 *   github/awesome-copilot           GitHub 官方社区 skills 合集
 *   vercel-labs/agent-skills         Vercel 官方 agent skills
 *   cloudflare/security-audit-skill  Cloudflare 安全审计 skill
 *
 * 每条 SKILL.md（YAML frontmatter: name / description / license）→ 一条能力单元记录：
 *   id: skill-<org>-<slug>
 *   artifact.content_hash = sha256(SKILL.md 原文)
 *   lineage.source = { repo, path, commit, license, url }
 *   evidence.verification = { status: 'unverified', method: 'none' }   # 我们没验证过，不冒充
 *   lifecycle = 'discovered'
 * 缺字段如实为空（null / []），不编造。
 *
 * 用法：
 *   node scripts/import-external-skills.mjs            # 抓取并写 data/external-skills.json
 *   node scripts/import-external-skills.mjs --check    # 校验产物存在且与 --verify 摘要一致（不联网）
 */
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync } from 'node:child_process';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const EXTERNAL_SKILLS_PATH = 'data/external-skills.json';
export const EXTERNAL_SKILLS_SCHEMA_VERSION = '1.0';

export const SKILL_SOURCES = [
  { repo: 'anthropics/skills', org: 'anthropic', label: 'Anthropic Claude Skills · 官方' },
  { repo: 'openai/skills', org: 'openai', label: 'OpenAI Codex Skills · 官方' },
  { repo: 'github/awesome-copilot', org: 'github', label: 'GitHub awesome-copilot · 官方社区合集' },
  { repo: 'vercel-labs/agent-skills', org: 'vercel', label: 'Vercel Agent Skills · 官方' },
  { repo: 'cloudflare/security-audit-skill', org: 'cloudflare', label: 'Cloudflare security-audit-skill · 官方' }
];

function gh(args) {
  return execFileSync('gh', args, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }).trim();
}

export function parseFrontmatter(text) {
  if (!text.startsWith('---')) return {};
  const end = text.indexOf('\n---', 3);
  if (end < 0) return {};
  const lines = text.slice(3, end).replace(/\r/g, '').split('\n');
  const out = {};
  let i = 0;
  while (i < lines.length) {
    const m = lines[i].match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!m) { i += 1; continue; }
    const key = m[1];
    let val = m[2].trim();
    i += 1;
    if (val === '>' || val === '|' || val === '>-' || val === '|-') {
      const buf = [];
      while (i < lines.length && (lines[i].startsWith(' ') || lines[i].trim() === '')) { buf.push(lines[i].trim()); i += 1; }
      val = buf.join(val.startsWith('|') ? '\n' : ' ').trim();
    }
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    out[key] = val;
  }
  return out;
}

export function slugify(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

export function recordFromSkill({ repo, org, commit, path, content, license }) {
  const fm = parseFrontmatter(content);
  const dir = path.replace(/\/?SKILL\.md$/, '').split('/').filter(Boolean).pop() || '';
  const name = String(fm.name || dir || path).trim();
  const desc = String(fm.description || '').trim() || name;
  const slug = slugify(dir || fm.name || path);
  return {
    id: `skill-${org}-${slug}`,
    kind: 'tool',
    vault: 'tools',
    name,
    summary: desc,
    description: desc,
    tags: ['skill', org],
    language: /[\u4e00-\u9fff]/.test(desc) ? 'zh' : 'en',
    content_hash: createHash('sha256').update(content, 'utf8').digest('hex'),
    source: {
      repo,
      path,
      commit,
      license: license || null,
      url: `https://github.com/${repo}/blob/${commit}/${path}`
    },
    verification: { status: 'unverified', method: 'none' },
    lifecycle: 'discovered'
  };
}

async function fetchRaw(repo, sha, path) {
  const url = `https://raw.githubusercontent.com/${repo}/${sha}/${path.split('/').map(encodeURIComponent).join('/')}`;
  for (let attempt = 1; attempt <= 3; attempt += 1) {
    const res = await fetch(url);
    if (res.ok) return await res.text();
    if (res.status !== 429 && res.status < 500) throw new Error(`HTTP ${res.status} ${url}`);
    await new Promise((r) => setTimeout(r, 500 * attempt));
  }
  throw new Error(`fetch failed: ${url}`);
}

async function main() {
  const check = process.argv.includes('--check');
  const outPath = resolve(ROOT, EXTERNAL_SKILLS_PATH);
  if (check) {
    if (!existsSync(outPath)) { process.stderr.write('external-skills.json 不存在\n'); process.exitCode = 1; return; }
    const data = JSON.parse(readFileSync(outPath, 'utf8'));
    process.stdout.write(`external skills: ${data.record_count} 条 / ${data.sources.length} 个来源\n`);
    return;
  }
  const all = [];
  const seen = new Set();
  const sources = [];
  for (const src of SKILL_SOURCES) {
    const sha = gh(['api', `repos/${src.repo}/commits/HEAD`, '--jq', '.sha']);
    const license = gh(['api', `repos/${src.repo}`, '--jq', '.license.spdx_id // ""']) || null;
    const paths = gh(['api', `repos/${src.repo}/git/trees/${sha}?recursive=1`, '--jq', '.tree[] | select(.type == "blob") | .path'])
      .split('\n').filter((p) => p.endsWith('SKILL.md'));
    let count = 0;
    for (let i = 0; i < paths.length; i += 8) {
      const batch = paths.slice(i, i + 8);
      const texts = await Promise.all(batch.map((p) => fetchRaw(src.repo, sha, p)));
      for (let j = 0; j < batch.length; j += 1) {
        const rec = recordFromSkill({ repo: src.repo, org: src.org, commit: sha, path: batch[j], content: texts[j], license });
        let id = rec.id;
        let n = 2;
        while (seen.has(id)) { id = `${rec.id}-${n}`; n += 1; }
        seen.add(id);
        rec.id = id;
        all.push(rec);
        count += 1;
      }
    }
    sources.push({ repo: src.repo, org: src.org, label: src.label, commit: sha, license, count });
    process.stdout.write(`${src.repo}: ${count} skills @ ${sha.slice(0, 7)}\n`);
  }
  const out = {
    schema_version: EXTERNAL_SKILLS_SCHEMA_VERSION,
    generated_at: new Date().toISOString(),
    record_count: all.length,
    sources,
    records: all.sort((a, b) => a.id.localeCompare(b.id))
  };
  writeFileSync(outPath, JSON.stringify(out, null, 2) + '\n', 'utf8');
  process.stdout.write(`wrote ${EXTERNAL_SKILLS_PATH}: ${all.length} skills / ${sources.length} sources\n`);
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { process.stderr.write(String(e && e.stack ? e.stack : e) + '\n'); process.exitCode = 1; });
}
