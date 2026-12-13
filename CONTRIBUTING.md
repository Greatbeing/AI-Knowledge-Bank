# Contributing to AI Knowledge Bank

Thank you for your interest in contributing! We welcome contributions from developers, designers, AI practitioners, educators, and researchers.

## Code of Conduct

- Be respectful and inclusive
- Focus on constructive feedback
- Document reasoning, not just changes

## Getting Started

1. **Fork** the repository
2. **Clone** your fork locally
3. **Create a feature branch**: git checkout -b feat/your-feature-name
4. Follow the local development section in [README.md](README.md)
5. Make your changes and test locally

## Development Guidelines

### Code Style

- 2-space indentation (see .editorconfig)
- TypeScript for all .ts files
- ESLint config enforced via `npm run lint`
- Follow existing patterns; check `functions/api/` and `assets/` for reference

### Commit Messages

Use [Conventional Commits](https://www.conventionalcommits.org/):

- `feat`: new feature
- `fix`: bug fix
- docs: documentation only
- `refactor`: code change that neither fixes a bug nor adds a feature
- chore: maintenance tasks

Example: `fix: stop padding unmatched search results`

### Pull Request Process

1. Update CHANGELOG.md with your changes under [Unreleased]
2. Ensure `npm run lint` passes with zero warnings
3. Run `npm test` and `npm run build` locally
4. Link any related issues
5. Describe your changes clearly: what changed and why

### Adding a Knowledge Node

The site is read-only, so nodes are added through the data file, not a form:

1. Add the node to `data/db.json` following the [Genesis Node format](data/genesis_nodes.md)
2. Run `node scripts/sync-fallback-nodes.mjs` to regenerate the API snapshot
3. Run `node scripts/sync-fallback-nodes.mjs --check` to confirm the snapshot is current
4. Keep `validation_status` honest: use `self-validated` unless an external party has re-run it

### File Structure Reference

```text
.
|-- functions/api/          # Read-only Cloudflare Pages Functions API
|-- lib/                    # Shared browser API client
|-- types/                  # TypeScript type definitions
|-- assets/                 # Static assets: CSS, JS, images
|-- data/                   # Catalog source nodes and retrieval benchmark
`-- *.html                  # Static pages
```

## Questions?

Open an issue or start a discussion. We're happy to help!
