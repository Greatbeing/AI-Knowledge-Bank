#!/usr/bin/env node
/**
 * Generates the four vault pages from a single template.
 *
 * knowledge / tools / cases / community used to be four hand-copied files
 * sharing ~89% of their markup (only the metadata and a handful of copy
 * lines differ). They are now generated from TEMPLATE below plus the
 * per-page config in PAGES, and are gitignored build artifacts — regenerate
 * with `npm run pages:generate` instead of editing them directly.
 *
 * The optional "insights" section is wrapped in {{#insights}} markers:
 * community does not render it.
 */
import { writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const TEMPLATE = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>{{title}}</title>
  <meta name="description" content="{{metaDescription}}" />
  <link rel="canonical" href="https://aiknowledgebank.pages.dev/{{slug}}.html" />
  <meta property="og:type" content="website" />
  <meta property="og:title" content="{{ogTitle}}" />
  <meta property="og:description" content="{{ogDescription}}" />
  <meta property="og:url" content="https://aiknowledgebank.pages.dev/{{slug}}.html" />
  <meta property="og:image" content="https://aiknowledgebank.pages.dev/assets/readme/hero.svg" />
  <meta name="twitter:card" content="summary" />
  <meta name="twitter:title" content="{{twitterTitle}}" />
  <meta name="twitter:description" content="{{twitterDescription}}" />
  <link rel="icon" href="./assets/brand/akb-love-logo.svg" type="image/svg+xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=JetBrains+Mono:wght@500;600&family=Noto+Sans+SC:wght@400;500;600;700&family=Noto+Serif+SC:wght@600;700&display=swap" rel="stylesheet" />
  <link rel="stylesheet" href="./assets/base.css" />
  <link rel="stylesheet" href="./assets/vault-page.css" />
  <link rel="stylesheet" href="./assets/typography.css" />
  <link rel="stylesheet" href="./assets/experience-refresh.css" />
</head>
<body data-page="{{slug}}">
  <canvas id="network-canvas" aria-hidden="true"></canvas>

  <header class="nav">
    <div class="shell nav-inner">
      <a class="brand" href="./index.html" aria-label="AI Knowledge Bank home">
        <img class="brand-mark" src="./assets/brand/akb-love-logo.svg" alt="AI Knowledge Bank logo" />
        <span>AI Knowledge Bank</span>
      </a>
      <nav class="nav-links" aria-label="Primary navigation">
        <a class="nav-link" href="./knowledge.html" data-nav="knowledge" data-i18n="navKnowledge">知识库</a>
        <a class="nav-link" href="./tools.html" data-nav="tools" data-i18n="navTools">工具库</a>
        <a class="nav-link" href="./cases.html" data-nav="cases" data-i18n="navCases">案例库</a>
        <a class="nav-link" href="./community.html" data-nav="community" data-i18n="navCommunity">社区</a>
      </nav>
      <div class="nav-actions">
        <a class="nav-button" href="./index.html" data-i18n="backHome">首页</a>
      <a class="nav-button primary" href="./index.html#dispatch" data-i18n="startLearning">跨库查找</a>
        <button id="language-toggle" class="nav-button" type="button" aria-label="Switch language">EN</button>
      </div>
    </div>
  </header>

  <main>
    <section class="page-hero">
      <div class="shell hero-grid">
        <div>
          <div class="pill" data-page-i18n="pageKicker">{{pageKicker}}</div>
          <h1 class="hero-title" data-page-i18n="pageTitle">{{pageTitle}}</h1>
        </div>
        <div class="hero-panel">
          <p class="hero-copy" data-page-i18n="pageCopy">{{pageCopy}}</p>
          <div class="metric-grid mt-6">
            <div class="metric"><strong id="metric-nodes">0</strong><span data-i18n="nodeCount">条目</span></div>
          </div>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="shell">
        <div class="section-head">
          <div>
            <h2 class="section-title" data-page-i18n="sectionTitle">{{sectionTitle}}</h2>
          </div>
          <p class="section-copy" data-page-i18n="sectionCopy">{{sectionCopy}}</p>
        </div>
        <section class="dispatch-panel" aria-labelledby="dispatch-title">
          <div class="dispatch-copy">
          <span class="panel-kicker" data-i18n="dispatchKicker">跨库查找</span>
          <h2 id="dispatch-title" data-i18n="dispatchTitle">从一个问题，找到解释、路径和证据。</h2>
          <p data-i18n="dispatchCopy">{{dispatchCopy}}</p>
          </div>
          <form id="dispatch-form" class="dispatch-form">
            <input id="dispatch-query" class="dispatch-input" type="search" autocomplete="off" data-i18n-placeholder="dispatchPlaceholder" placeholder="例如：跨境营销团队要优化 AI 本地化 SOP" />
          <button id="dispatch-run" class="dispatch-button" type="submit" data-i18n="dispatchRun">查找三层结果</button>
          </form>
          <p id="dispatch-status" class="dispatch-status" aria-live="polite" data-i18n="dispatchReady">输入一个真实问题，开始跨库查找</p>
          <div id="dispatch-results" class="dispatch-results" aria-live="polite">
            <article class="dispatch-result" data-dispatch-layer="knowledge"></article>
            <article class="dispatch-result" data-dispatch-layer="tools"></article>
            <article class="dispatch-result" data-dispatch-layer="cases"></article>
          </div>
        </section>
        <div class="toolbar">
          <input id="page-search" class="search-input" type="search" placeholder="筛选当前页面内容" />
          <select id="source-filter" class="filter-select" aria-label="Filter by source">
            <option value="all" data-i18n="sourceAll">全部来源</option>
            <option value="fallback">Demo</option>
          </select>
          <select id="trust-filter" class="filter-select" aria-label="Filter by minimum trust">
            <option value="0" data-i18n="trustAll">全部可信度</option>
            <option value="70">70%+</option>
            <option value="80">80%+</option>
            <option value="90">90%+</option>
          </select>
          <span id="result-status" class="result-status" role="status" aria-live="polite">正在加载</span>
        </div>
        <div id="node-grid" class="node-grid" aria-live="polite"></div>
      </div>
    </section>
{{#insights}}

    <section class="section">
      <div class="shell">
        <div class="section-head">
          <div>
            <h2 class="section-title" data-page-i18n="insightTitle">{{insightTitle}}</h2>
          </div>
          <p class="section-copy" data-page-i18n="insightCopy">{{insightCopy}}</p>
        </div>
        <div id="insight-grid" class="insight-grid"></div>
      </div>
    </section>
{{/insights}}
  </main>

  <footer class="footer">
    <div class="shell" data-i18n="footer">AI Knowledge Bank：只读目录，条目均标注验证状态。</div>
  </footer>

  <div id="detail-panel" class="detail-panel" aria-hidden="true">
    <div class="detail-backdrop" data-detail-close></div>
    <article class="detail-dialog" role="dialog" aria-modal="true" aria-labelledby="detail-title">
      <button class="detail-close" type="button" data-detail-close aria-label="Close detail">&times;</button>
      <div id="detail-content"></div>
    </article>
  </div>

  <script type="module" src="./assets/vault-page.js"></script>
</body>
</html>
`;

export const PAGES = [
  {
    slug: 'knowledge',
    title: 'Knowledge Vault | Principles & decision frameworks — AI Knowledge Bank',
    metaDescription: 'Explore explainable principles, decision frameworks, and evidence-backed boundaries behind effective AI methods.',
    ogTitle: 'Knowledge Vault | AI Knowledge Bank',
    ogDescription: 'Principles, cognitive models, explainers, and decision frames for AI-era knowledge work.',
    twitterTitle: 'Knowledge Vault | AI Knowledge Bank',
    twitterDescription: 'Principles, cognitive models, explainers, and decision frames for AI-era knowledge work.',
    pageKicker: '知识库 / Knowledge',
    pageTitle: '先理解为什么，再决定用什么。',
    pageCopy: '这里保存可解释的原则、判断框架和边界条件。每个条目都说明适用场景、证据来源和复审条件。',
    sectionTitle: '可解释的判断条目',
    sectionCopy: '这些知识条目构成跨库查找的解释层。',
    dispatchCopy: '描述你的目标，查看解释、执行路径和真实案例。',
    insightTitle: '判断框架如何获得可信度',
    insightCopy: '它必须说清问题边界、推理依据、适用条件和复审时机。'
  },
  {
    slug: 'tools',
    title: 'Tools Vault | Reusable AI workflows — AI Knowledge Bank',
    metaDescription: 'Discover reusable AI agents, prompts, workflows, automation paths, and human review checkpoints.',
    ogTitle: 'Tools Vault | AI Knowledge Bank',
    ogDescription: 'Agents, prompts, workflows, automation routes, and sandbox recipes for AI-powered productivity.',
    twitterTitle: 'Tools Vault | AI Knowledge Bank',
    twitterDescription: 'Agents, prompts, workflows, automation routes, and sandbox recipes for AI-powered productivity.',
    pageKicker: '工具库 / Tools',
    pageTitle: '把有效方法，变成可以重复执行的路径。',
    pageCopy: '这里组织 Agent、Prompt、工作流和人工确认点。每个方法都说明输入、步骤、质量标准和复用边界。',
    sectionTitle: '可执行的方法',
    sectionCopy: '这些方法可以组合成面向具体目标的执行路径。',
    dispatchCopy: '描述你的目标，查看解释、执行路径和真实案例。',
    insightTitle: '方法如何变成可复用流程',
    insightCopy: '把输入契约、执行步骤、人工判断和质量标准放在同一条路径里。'
  },
  {
    slug: 'cases',
    title: 'Cases Vault | Real-world AI evidence — AI Knowledge Bank',
    metaDescription: 'Review real-world outcomes, before-and-after records, and limitations to assess whether an AI method transfers.',
    ogTitle: 'Cases Vault | AI Knowledge Bank',
    ogDescription: 'Before/after records, SOP reviews, validation evidence, and version trees from real AI applications.',
    twitterTitle: 'Cases Vault | AI Knowledge Bank',
    twitterDescription: 'Before/after records, SOP reviews, validation evidence, and version trees from real AI applications.',
    pageKicker: '案例库 / Cases',
    pageTitle: '用真实结果，判断一种方法能否迁移。',
    pageCopy: '这里记录背景、做法、Before/After、结果与限制。案例不是成功展示，而是帮助你判断“在什么条件下有效”。',
    sectionTitle: '可追溯的案例证据',
    sectionCopy: '这些案例构成跨库查找的证据层，让建议可以被核对。',
    dispatchCopy: '输入你的目标，系统会跨三库返回知识解释、执行路径和真实案例。',
    insightTitle: '案例如何成为证据',
    insightCopy: '保留上下文、过程、结果、限制和人工复核，才有迁移价值。'
  },
  {
    slug: 'community',
    title: 'Community | Validate and evolve AI knowledge — AI Knowledge Bank',
    metaDescription: 'Validate methods, share real-world outcomes, and help reliable AI practices evolve into shared standards.',
    ogTitle: 'Community Evolution | AI Knowledge Bank',
    ogDescription: 'Track validation, usage, forks, merges, decay, and disputes in the knowledge evolution network.',
    twitterTitle: 'Community Evolution | AI Knowledge Bank',
    twitterDescription: 'Track validation, usage, forks, merges, decay, and disputes in the knowledge evolution network.',
    pageKicker: '社区 / Community',
    pageTitle: '等待更多证据的方法。',
    pageCopy: '这里汇总三库中尚未经过外部复跑的条目。每条都标注了验证状态，便于判断证据强度。',
    sectionTitle: '等待进一步验证的方法',
    sectionCopy: '这里优先展示适合继续使用、质疑和补充证据的方法。',
    dispatchCopy: '输入你的目标，系统会跨三库返回知识解释、执行路径和真实案例。',
    insightTitle: null,
    insightCopy: null
  }
];

export function renderVaultPage(page) {
  let html = TEMPLATE;
  for (const [key, value] of Object.entries(page)) {
    if (value == null) continue;
    html = html.replaceAll(`{{${key}}}`, String(value));
  }

  if (page.insightTitle) {
    html = html.replace('{{#insights}}\n', '').replace('{{/insights}}\n', '');
  } else {
    html = html.replace(/\{\{#insights\}\}[\s\S]*?\{\{\/insights\}\}\n/, '');
  }

  const unresolved = html.match(/\{\{[^}]+\}\}/g);
  if (unresolved) {
    throw new Error(`Unresolved template tokens for ${page.slug}: ${[...new Set(unresolved)].join(', ')}`);
  }
  return html;
}

export function generateVaultPages(rootDir) {
  const written = [];
  for (const page of PAGES) {
    const path = resolve(rootDir, `${page.slug}.html`);
    writeFileSync(path, renderVaultPage(page), 'utf8');
    written.push(path);
  }
  return written;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
  const written = generateVaultPages(root);
  process.stdout.write(`Generated ${written.length} vault pages: ${written.map((p) => p.split(/[\\/]/).pop()).join(', ')}\n`);
}
