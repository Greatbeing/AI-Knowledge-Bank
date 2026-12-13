# Changelog

All notable changes to this project will be documented in this file.

## [Unreleased]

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
