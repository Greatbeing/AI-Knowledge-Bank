# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

### Changed — 2026-12-17 · 概念阶段主线：外部智能的涌现与进化

- 首页按概念阶段主线重写：**两个沉积层（参数层 RSI ↔ 外部层）→ 目标 → 与算力回收的分工 → 路线图 → 一分钟体验 MVP → 能力目录（作为公开台账）**。目录不再占据首屏。
- 新增「一分钟体验」MVP：输入一个任务 → `/api/search` 在 35 条只读快照上检索 → 给出 知识 → 工具 → 案例 的能力路径；点任一卡片看五件套。
- MVP 现在可以把能力路径一键复制为 `akb.capability-route/0.1` 能力包：携带候选资产的 id、验证状态、契约、证据与谱系，并明确“未执行、不包含执行权限”，可直接粘贴给 agent。
- 能力包新增机器可读 schema 与文档；当契约为空时显式标出 `contract_status: "unspecified"` 与 `requires_contract_review: true`，不编造契约。
- 首页“理念”节新增涌现门槛：当前 35 条能力单元 + 0 复用事件 + 0 组合关系，明确“这是骨架，不是会进化的系统”。
- **个人作品页从站点移除**（`portfolio.html` 与其构建入口）；首页与页脚改为链接算力回收仓库（compute-recycling），不重复造轮子。
- 新增 `docs/VISION.md`（概念、目标、路线图、成功标准、非目标）；README / docs 索引同步。
- 能力单元五件套、`/api/*` 数据契约保持不变。

### Removed
- The Supabase backend: `supabase/migrations/` (6 files, 2,375 lines), `lib/auth.ts`, `lib/supabase-config.*`, `types/supabase.ts`, and the `@supabase/supabase-js` dependency. The hosted project no longer resolves, so every API call had been silently falling back to demo data.
- `dashboard.html` and the GitHub OAuth sign-in, profile, badge, notification, and leaderboard surface.
- `POST /api/community-signals`, `GET /api/public-config`, `GET /api/leaderboard`, and the community validation panel. The site is now read-only and says so.
- Zero-reference dead code and its dependencies: `lib/workflow.ts`, `demo_v2.html`, `components/`, `types/index.ts`, the Tailwind/PostCSS pipeline, and 12 direct npm dependencies.

### Fixed
- Search no longer pads unrelated nodes into an unmatched query, and no longer returns a fabricated synthesis for it.
- A missing confidence score no longer renders as a percentage (`Math.max(62, null)` rendered 62%); the detail panel no longer shows "可信度 0%".
- The vault pages no longer display route and signal metrics derived from the node count.
- The trust filter is hidden when no node carries a real confidence score, instead of always returning zero results.

### Changed
- The four vault pages are now generated from one template (`scripts/build-vault-pages.mjs`) instead of four hand-copied files. They are gitignored build artifacts; `npm run pages:generate` regenerates them, and build/dev/test do it automatically. Generated output is byte-identical to the previous hand-written pages.
- The homepage's two demo catalogs (`methodCatalog` and `scenarioCatalog`) are merged into one: the dispatch scenario now reads its short copy/synthesis fields from `methodCatalog`. Rendered strings are unchanged.
- Six CSS rules that were byte-identical in the homepage inline style and `vault-page.css` (`*`, `html`, `::selection`, `#network-canvas`, `.shell`, `.brand-mark`) are extracted to `public/assets/base.css`, loaded first on both. Cascade order is preserved (each selector occurred exactly once at top level in both files).
- The 36 declarations shared by the remaining duplicated selectors (`:root`, `body`, `body::before`, `.nav`, `.nav-inner`, `.search-input`, `.pill`, `.metric`) are likewise moved to `base.css`; each page keeps only its differing declarations. Computed styles for sampled elements are unchanged.

### Added
- Regression tests for search honesty and read-only API contracts.
- `server/**/*.test.mjs` is now collected by Vitest, so the Node adapter tests actually run.
- Generator tests covering per-page metadata, the conditional insights section, and navigation links.

## [1.0.0] - 2026-06-10

### Added
- Three-vault architecture (knowledge, tool, case)
- CAS emergence algorithm with SQL triggers
- Full user system (auth, badges, notifications, leaderboard)
- Knowledge workflow (fork, validate, merge, comments)
- Cross-vault RAG MVP via SQL function
- Cloudflare Pages Functions backend
- Particle network UI on homepage
- Liquid glass design system
- Bilingual UI (zh/en)
- GitHub Pages deploy workflow

## [0.9.0] - 2024

- Knowledge node CRUD, validation workflow
- Fork and merge system with voting
- Comments, subscriptions, evolution history

## [0.5.0] - 2024

- Evolution tree visualization
- Scoring model (Hacker News gravity variant)

## [0.1.0] - 2024

- Concept validation and first interactive demo
