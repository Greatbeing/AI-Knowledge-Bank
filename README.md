# AI Knowledge Bank

[English](README.md) | [中文](README.zh-CN.md)

**Models evolve inside their parameters. Intelligence should also sediment outside them.**

Training evolves a model at the parameter level through RSI (recursive self-improvement); AI Knowledge Bank builds the external layer: letting context, tools, and evidence sediment through real use into **capability units** — callable, composable, testable, and retirable.

<p>
  <a href="https://aiknowledgebank.pages.dev"><strong>Cloudflare Live</strong></a>
  | <a href="https://greatbeing.github.io/AI-Knowledge-Bank/">GitHub Pages</a>
  | <a href="./docs/VISION.md">Vision &amp; roadmap</a>
  | <a href="./docs/POSITIONING.md">Positioning</a>
  | <a href="./docs/SEDIMENTATION.md">Sedimentation</a>
  | <a href="./docs/REVIEW-2026-12-17.md">Review &amp; rebuild</a>
  | <a href="https://github.com/Greatbeing/compute-recycling">Compute Recycling ↗</a>
</p>

## Positioning

**The core is intelligence reuse: letting intelligence assets sediment, be reused, and evolve through real use.** Storage and retrieval are only the carrier.

- **What it is**: a read-only catalog of capability units plus a reuse-signal entry point. Assets are discovered, compared, and retrieved here; after real use, reuse events flow back and drive promotion, demotion, and retirement.
- **What it is not**: not a community voting site, not a prompt collection, does not execute assets, and currently does not write data.
- **Division of labor with [compute-recycling](https://github.com/Greatbeing/compute-recycling)**:
  it handles asset sourcing (extraction / independent validation / grading / recycling rate); this repository handles reuse (catalog / retrieval / reuse signals / evolution metrics).
  See [docs/POSITIONING.md](docs/POSITIONING.md) for the full description.

## The atom of sedimentation: the capability unit (five parts)

| Component | Contents |
|---|---|
| Artifact | An executable skill / prompt / tool / workflow / judgment standard |
| Contract | Inputs and outputs, preconditions, cost, permissions, failure modes |
| Evidence | Tests, evaluations, real-use results (not self-assessment) |
| Lineage | Source, dependencies, composition, what superseded it |
| Lifecycle | candidate → validated → deprecated → retired |

See [docs/SEDIMENTATION.md](docs/SEDIMENTATION.md) for definitions and current state.

## Current state (honestly labeled)

- **616 capability units**, single data source `data/catalog.local.json`, split into two source buckets:
  **35 self** (`self`, ids not starting with `skill-`: 9 author self-validated
  + 22 compute-recycling curated reviews (verified, review-only)
  + 4 general atoms unverified) and **581 imported** official Agent Skills (`imported`, ids prefixed `skill-`, all unverified);
  a candidate pool of 166 is not exposed; 4 retired units are excluded.
- The API is **read-only** (no login, no database); the three vaults and the catalog share the same 616-unit snapshot.
- **Signal is live (2026-12-28)**: the `REUSE_EVENTS` KV binding is in place and `POST/GET /api/reuse-events` answers 200.
  **2 reuse events have been recorded** — `tool-failure-review-template` (self, 2026-12-28, caller `athena`, used to review a real CI 503 failure) and `skill-anthropic-pptx` (imported, 2026-12-29, caller `athena`).
- **Selection rule engine is live (2026-12-28)**: `lib/selection.mjs` (pure rules) + `scripts/selection.mjs` + `GET /api/selection`.
  Current fact: **2 reuse events → 0 proposals, 0 combination edges, 2 unresolved partner tags**
  (`phase1-import`, `ci-raw-503` are free-form labels, not catalog unit ids). No evidence, no proposal —
  the engine proposes nothing yet and never writes back to `data/catalog.local.json`. Rules and thresholds: [docs/SEDIMENTATION.md](docs/SEDIMENTATION.md).
- **Apply loop is live (2026-12-28)**: `lib/selection-apply.mjs` (pure, idempotent, no I/O) + `scripts/selection-apply.mjs` (dry-run by default; `--write` / `--json` / `--api` / `--events`) + `data/selection-applied.json` (append-only ledger). `scripts/build-catalog.mjs` reads the ledger as a `lifecycle.state` override layer, and `GET /api/selection` returns it as `applied`. Current fact: **0 proposals → 0 applied** — selection has not changed any catalog state yet.
- **Metrics layer is live (2026-12-28)**: `lib/metrics.mjs` (pure functions) + `scripts/metrics.mjs` + `GET /api/metrics` compute reuse rate, combination gain, and asset half-life from the same reuse events; the report now carries `buckets: { self, imported }` (same shape as the top level) next to the overall report.
  Current fact with 2 events (live `/api/metrics`, 2027-01-01): overall reuse **2/616 ≈ 0.32%** (`reuse.used_assets=2`, `coverage=0.0032`, 2 events, 1 caller), split by bucket **self 1/35 ≈ 2.86%** (`coverage=0.0286`) and **imported 1/581 ≈ 0.17%** (`coverage=0.0017`); combination gain **`null`** (no solo-vs-combined data, not fabricated); half-life is a **90-day evidence-decay assumption** (`0.5^(age_days/90)`), with `decayed_events=1.9913` at the latest event time (offline CLI default) and **≈1.9521** as of 2027-01-01T00:44Z on the live endpoint (request-time); measured survival time `measured_days` stays **`null`** (events carry no state-transition records). Formulas and assumptions: [docs/SEDIMENTATION.md](docs/SEDIMENTATION.md).
- **Contract coverage by bucket** — `self` (35 units): requirements **35/35**, inputs/outputs **13/35**. The 9 self-validated units declare `inputs` + `outputs` + `requirements` (2026-12-28); the 26 compute-recycling units carry `requirements` derived from upstream manifest fields (`implementation.type=prompt`; the 4 general units append their `preconditions` to `runtime`), `dependencies`/`environment_variables` stay empty because upstream declares none; the 4 `ce.general.*` units carry inputs/outputs copied verbatim from the upstream manifest and the 22 writing atoms declare neither upstream, so they stay null. `imported` (581 official Agent Skills): requirements **0/581**, inputs/outputs **0/581** (they ship SKILL.md text and source only). Overall: requirements **35/616**, inputs/outputs **13/616**.
- **Not yet established**: no external independent re-runs; two reuse events are not enough to support any metric conclusion (combination gain and measured half-life are still `null`).
- See [docs/REVIEW-2026-12-17.md](docs/REVIEW-2026-12-17.md) for the detailed gaps.

## Data flow

```
data/db.json (9 own methods)  +  data/compute-recycling.json (26 visible-layer units)
                 +  data/external-skills.json (581 imported official Agent Skills)
                 +  data/selection-applied.json (apply ledger → lifecycle.state override; empty today)
                 └─ scripts/build-catalog.mjs ─▶ data/catalog.local.json (616 capability units: 35 self + 581 imported)
                       ├─ functions/api/[[path]].js (online read-only API)
                       ├─ scripts/retrieval-eval.mjs (retrieval benchmark)
                       └─ scripts/audit-units.mjs (five-part completeness audit, with self / imported buckets)
```

## Quick start

```bash
npm install
npm run dev            # vite (generates the three-vault pages)
npm test               # vitest
npm run lint
npm run build && npm run check:dist
npm run catalog:build  # rebuild data/catalog.local.json
npm run catalog:check  # verify the catalog is up to date
npm run bench:retrieval
npm run units:audit    # five-part completeness
npm run selection:report  # selection report from live reuse events
npm run selection:apply   # dry-run selection apply (add --write to append the ledger)
npm run metrics:report    # metrics report from live reuse events
```

## API (read-only)

| Endpoint | Purpose |
|---|---|
| `GET /api/health` | Health status, version, catalog counts |
| `GET /api/vaults` | The three vaults (knowledge 3 / tools 29 / cases 3) and statistics |
| `GET /api/vaults/:id` | A single node |
| `GET /api/search?q=&locale=&limit=` | Structured cross-vault search (token-weighted) |
| `GET /api/catalog?q=&vault=&kind=&locale=&limit=&cursor=` | Paginated capability catalog (each entry is a capability unit) |
| `GET /api/catalog/:id` | A single capability unit (five parts) |
| `POST/GET /api/reuse-events` | Reuse events (append-only; GET public, POST requires X-Reuse-Write-Key and a catalog asset_id) |
| `GET /api/selection` | Selection report (promote/demote/retire proposals + combinations + `applied` ledger; rules in `lib/selection.mjs`, apply loop in `lib/selection-apply.mjs`) |
| `GET /api/metrics` | Metrics report (reuse rate / combination gain / asset half-life, with `buckets: { self, imported }`; pure functions in `lib/metrics.mjs`) |

Record a real use — only after a unit was actually used, never for reading or liking:

```bash
REUSE_WRITE_KEY=<shared-secret> node scripts/reuse-event.mjs --asset <unit-id> --result success|fail|abandoned --caller <who>
node scripts/reuse-event.mjs --summary      # per-unit totals
```

Read the selection report from the same events (proposals + combinations, read-only):

```bash
npm run selection:report                    # human-readable
node scripts/selection.mjs --json           # machine-readable
node scripts/selection.mjs --events <file>  # offline, no network
```

Apply proposals to the audit ledger (dry-run by default; it never edits `data/catalog.local.json`):

```bash
npm run selection:apply                     # dry-run (no file written)
node scripts/selection-apply.mjs --write    # append to data/selection-applied.json
node scripts/selection-apply.mjs --json     # machine-readable
node scripts/selection-apply.mjs --events <file>  # offline, no network
```

After `--write`, run `npm run catalog:build` to project the ledger into `data/catalog.local.json`.
Current fact: 0 proposals → 0 applied; `data/selection-applied.json` is `[]`.

Read the metrics report from the same events (reuse rate, combination gain, half-life, read-only; `null` when data is missing):

```bash
npm run metrics:report                    # human-readable
node scripts/metrics.mjs --json           # machine-readable
node scripts/metrics.mjs --events <file>  # offline, no network
```

Deployment: Cloudflare Pages (`wrangler pages deploy dist --project-name aiknowledgebank --branch main`);
GitHub Pages is a static mirror.

## Documentation

- [docs/VISION.md](docs/VISION.md): vision and roadmap — two sedimentation layers, goals, division of labor, roadmap
- [docs/SEDIMENTATION.md](docs/SEDIMENTATION.md): how AI intelligence sediments (the five-part capability unit)
- [docs/POSITIONING.md](docs/POSITIONING.md): positioning, division of labor, and data flow
- [docs/REVIEW-2026-12-17.md](docs/REVIEW-2026-12-17.md): full review and system rebuild
- [docs/ASSET-STANDARD.md](docs/ASSET-STANDARD.md): capability-manifest 1.1 (the original external asset standard)
- [docs/RETRIEVAL_BENCHMARK.md](docs/RETRIEVAL_BENCHMARK.md): retrieval benchmark
- [docs/CAPABILITY-IMPORTER.md](docs/CAPABILITY-IMPORTER.md): Phase 1 read-only importer
- [docs/ENTRY_TEMPLATE.md](docs/ENTRY_TEMPLATE.md): entry writing template
- [docs/README.md](docs/README.md): documentation index (including archives)

## License

MIT
