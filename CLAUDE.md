# CLAUDE.md: MCP resource server LAB

Tier: Tool. A config-driven MCP resource server: tools, data, resources and prompts come from `verticals/<name>/{vertical.json,schema.sql,seed.json}`, answered from a bundled SQLite database. Repo: https://github.com/curtismu7/mcp-resource-server-LAB. Read `README.md` first; the rulebook is `~/Development/STANDALONE-RULES.md` (skill `standalone-demo`).

## Run and test
- Needs Node 26 or newer. `npm ci`, `npm run build`, `npm run doctor`, `npm start` (binds `127.0.0.1:7844`). Docker: `docker compose up --build -d` publishes `127.0.0.1:${HOST_PORT:-7844}` only.
- `npm test` = jest (all verticals' tools, HTTP MCP, helm render) plus `node --test` for the forbidden-strings gate, the doctor and the compose file. `npm run typecheck`. Run suites on the Air (`air-test`), not on this Mac.
- `GET /api/health` answers `demo-health/1` for the shelf; `GET /health` is the older status.
- `GET /` is a read-only status page (`src/landingPage.ts`): no script, no controls, never a setting's value. It inlines the vendored `ui/standalone-ui.css`; never edit that copy, re-vendor it from `AI-DEMO-Standalone/shared/` and update `ui/standalone-ui.sha256`. Rules 19 and 22 are waived for it (`docs/rule-19-waiver.md`, owner 2026-12-05); adding a control ends the waiver.

## Rules that bite
- Loopback by default: `HOST` defaults to `127.0.0.1`. Only the Docker image sets `HOST=0.0.0.0`, and compose publishes on 127.0.0.1. Do not widen either.
- No real tenant is needed. A PingOne environment is optional (`.env.example`); never commit `.env`, never print a setting's value, no identifiers from other projects.
- The forbidden-strings gate (`npm run check:forbidden`, CI job `forbidden-strings`, secret `FORBIDDEN_STRINGS`) fails on a string from the owner's list, an unlisted UUID in docs or an unlisted private hostname. Counts only are printed.
- CI is GitHub-hosted (ubuntu-latest), Node 26 only: build, forbidden-strings, gitleaks. No self-hosted runners, no image publishing from this repo.
- Docker is OrbStack, never Docker Desktop. The SE k8s mock build is deferred; the Helm chart stays as documentation.
- No AI attribution anywhere (owner, 2026-11-07): no Co-Authored-By trailer and no "Generated with" line in commits, PR bodies or files; CI runs `scripts/check-no-ai-attribution.sh`.

## Shelf
`docs/shelf-entry.json` registers this app (tag `mcp-server-built`). Run `scripts/check-drift.sh <this clone>` from the AI-DEMO-Standalone parent before a PR.
