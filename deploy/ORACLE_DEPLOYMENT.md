# Oracle Cloud deployment (staged, not yet deployed)

This repository contains an optional Node.js adapter and Docker Compose topology for a future Oracle Cloud VM deployment. Nothing in this document provisions infrastructure.

## Architecture

- **Frontend:** the existing Vite build, served by Nginx.
- **API:** the existing `functions/api/[[path]].js` Fetch handler, called through `server/oracle-api.mjs` under Node.js 24.
- **Data:** the pinned catalog snapshot inside the handler. The API is read-only — there is no database and no identity layer.
- **Ingress:** Nginx proxies `/api/*` to the private API container. The Compose file binds the web container to `127.0.0.1:8081`; it is not directly public.

The Node adapter intentionally reuses the existing API handler instead of duplicating business logic. The API runtime health response reports `oracle-node` when run through this adapter. The `API_ALLOWED_ORIGINS` environment variable adds exact browser origins to the existing allowlist.

## Files

- `Dockerfile`: `api` and `frontend` build targets.
- `docker-compose.oracle.yml`: API + Nginx services; API port is not published to the host.
- `deploy/nginx.conf`: reverse proxy and static file serving.
- `server/oracle-api.mjs`: Node HTTP adapter.
- `.env.oracle.example`: non-secret environment template.

## Local validation before any VM deployment

1. Install the repository's pinned Node dependencies with `npm ci`.
2. Run `npm run lint`, `npm run test`, `npm run build`, and `npm run check:dist`.
3. Copy `.env.oracle.example` to `.env.oracle` and set the exact frontend origin.
4. Run `docker compose -f docker-compose.oracle.yml config` to validate Compose interpolation.
5. Build images with `docker compose -f docker-compose.oracle.yml build`.
6. Only after the VM, firewall, TLS reverse proxy, backups, and monitoring are reviewed should the stack be started.

## Production exposure requirements

- Keep API port 8080 private; do not add a host port mapping.
- Keep the web container bound to loopback. Configure a host-level TLS reverse proxy (or an equivalent managed ingress) before exposing the site.
- Do not expose port 8081 directly to the public internet.
- Configure Oracle Cloud network security rules and the VM firewall deliberately; only expose the required TLS ingress.
- The Nginx proxy overwrites forwarded client-IP headers. Do not bypass it and expose the API container directly.
- Configure `API_ALLOWED_ORIGINS` with exact origins, not wildcards.

## Current limitations

- No Oracle VM has been inspected or modified by this repository change.
- No Azure resources have been created.
- No TLS certificate or host-level reverse proxy is configured here.
- The current Cloudflare/GitHub Pages deployment remains unchanged until an explicitly approved cutover.
