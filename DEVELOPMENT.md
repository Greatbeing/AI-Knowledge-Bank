# AI Knowledge Bank Development Status

This file tracks the current engineering state of the repository. For product vision and user-facing setup, start with `README.md`.

## Current Phase

AI Knowledge Bank is a **read-only** site in the V1.0 track. The current surface includes:

- Static Vite pages for the homepage and four dedicated vault pages.
- A read-only Cloudflare Pages Functions API under `functions/api/[[path]].js`.
- A pinned catalog snapshot generated from `data/db.json` by `scripts/sync-fallback-nodes.mjs`.
- Three dedicated vault pages with filtering, detail panels, and Cross-Vault Dispatch.
- A text health gate to prevent mojibake regressions in public docs and runtime source.

There is **no database, no authentication, and no write path**. The previously
shipped Supabase backend (migrations, OAuth dashboard, community signal writes)
was removed because the hosted project no longer resolves and every call had
been silently falling back to demo data.

## Verification Commands

Run these before committing user-facing or runtime changes:

```bash
npm run check:text
npm run lint
npm test
npm run build
npm run check:dist
```

Use `npm run preview` after `npm run build` when visual inspection is needed.

## Text Health

`npm run check:text` runs `scripts/check-text-health.mjs`. It scans public documentation and runtime source files for common mojibake signatures while skipping generated folders:

- `.git`
- `.vite`
- `dist`
- `node_modules`

The check script itself is skipped because it contains the mojibake signatures it searches for.

## Architecture Snapshot

```text
AI Knowledge Bank
|-- index.html                 # Main public experience
|-- assets/                    # Shared CSS, JS, and visual assets
|-- data/                      # Catalog source nodes and retrieval benchmark
|-- functions/api/             # Read-only Cloudflare Pages Functions API
|-- lib/                       # Shared browser API client
|-- types/                     # Shared TypeScript definitions
`-- scripts/                   # Catalog build, retrieval eval, verification
```

The four vault pages (`knowledge.html`, `tools.html`, `cases.html`,
`community.html`) are **generated** from a single template in
`scripts/build-vault-pages.mjs` and are gitignored. Run
`npm run pages:generate` before serving the repo root directly
(e.g. `npm run dev:local`); `npm run dev`, `npm run build`, and the test
setup all regenerate them automatically.

## Recent Completed Work

- Phase 1: repaired quality foundation, Chinese copy, contributor text, and core verification.
- Phase 2: improved dedicated vault pages with readable fallbacks, filtering, and node details.
- Phase 3: added Cross-Vault Dispatch panels to all dedicated vault pages.
- Phase 4: added text health verification and documented the guardrail.
- Phase 5: removed the dead Supabase backend, the OAuth dashboard, and the community signal write path; the product is now an honest read-only catalog.
- Phase 5.1: fixed search honesty — unmatched queries no longer return padded unrelated nodes or a fabricated synthesis, and null confidence no longer renders as a percentage.
- Phase 5.2: deleted zero-reference dead code, dead pages, and their dependencies.

## Backlog

High priority:

- Decide the storage backend for a real write path (Cloudflare D1 is the leading candidate).
- Add UI smoke checks for the dedicated vault pages.

Medium priority:

- Expand the catalog beyond the current 9 nodes (a read-only importer already produces 231 records from pinned sources).
- Add a lightweight analytics dashboard for retrieval usage.

Future:

- Add semantic search to improve Cross-Vault retrieval quality.
- Re-introduce contribution, validation, and fork flows once a storage backend exists.
- Add governance workflows for disputes, merges, and community standards.

## Commit Expectations

- Keep commits scoped to one phase or one bugfix.
- Run `npm run check:text`, `npm run lint`, `npm test`, `npm run build`, and `npm run check:dist` before pushing.
- Update `CHANGELOG.md` under `[Unreleased]` when adding visible behavior, scripts, docs, or deployment changes.
