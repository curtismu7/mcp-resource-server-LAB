# MCP resource server LAB

Tier: Tool
Repo: https://github.com/curtismu7/mcp-resource-server-LAB

A **banking MCP server** whose tools, data, resources and prompts are
defined by config files, not code. Switch it to another vertical by
changing one setting. Every answer comes from the server's own bundled
SQLite database — no backend service is involved. Bring your own PingOne
environment for tokens.

## Quick start

    docker compose up --build -d

It works with no `.env`: the defaults apply and everything runs offline. To use
your own PingOne environment, `cp .env.example .env` and set
`MCP_RESOURCE_SERVER_RESOURCE_URI`, `PINGONE_ENVIRONMENT_ID` and `PINGONE_REGION`;
leave `PINGONE_ISSUER` commented out until you have real tokens (see "Auth modes").

The port is published on `127.0.0.1:7844` only (loopback), serving the `banking`
vertical. Its database is `./data/banking.db`, created and seeded at
startup from `verticals/banking/`; a restart never re-seeds a non-empty
table, so edits you make to the database stick.

## Postman collection

`postman/mcp-resource-server-lab.postman_collection.json` covers the public
surface (health, RFC 9728 metadata) and the MCP JSON-RPC surface over
`POST /mcp`: initialize, tools/list, a no-token 401 negative and an
insufficient-scope negative. A folder pre-request builds a well-formed
unsigned test JWT (right `aud`, `banking:read` scope) into the
`SAMPLE_TOKEN` collection variable, so with `STRICT_AUTH=false` (default)
the collection runs with no setup. With `STRICT_AUTH=true`, set
`SAMPLE_TOKEN` to a real PingOne-minted token instead.

```
node ../../shared/postman/generator.mjs --spec postman/spec.json            # regenerate (never hand-edit the output)
node ../../shared/postman/fill-env.mjs  --spec postman/spec.json            # owner machine: fills postman/mcp-resource-server-lab.live.environment.json from ~/Development/.env (git-ignored)
npx newman run postman/mcp-resource-server-lab.postman_collection.json -e postman/mcp-resource-server-lab.live.environment.json
```

## Switching vertical

    VERTICAL=healthcare docker compose up --build

Now `tools/list` shows the healthcare tools, `scopes_supported` is
`healthcare:read`, and the data comes from `./data/healthcare.db`. Nothing
else changes — same auth, same port, same endpoints. `VERTICAL` names a
folder under `verticals/`.

## What's in a vertical

    verticals/banking/
      vertical.json   # tools, resources, prompts
      schema.sql      # CREATE TABLE IF NOT EXISTS ...
      seed.json       # { "<table>": [ rows ] } — applied only to empty tables

A tool is an MCP tool definition plus the SQL that answers it:

    {
      "name": "get_account_balance",
      "description": "Current and available balance for one account.",
      "inputSchema": {
        "type": "object",
        "properties": { "account_id": { "type": "string", "description": "Account id, e.g. ACC-001" } },
        "required": ["account_id"]
      },
      "requiredScopes": ["banking:read"],
      "intentHints": ["what's my balance"],
      "sql": "SELECT id AS account_id, nickname, balance, available, currency FROM accounts WHERE id = :account_id",
      "result": "one"
    }

- `sql` — one `SELECT`. `:name` parameters are bound from the tool's
  arguments by name; a parameter with no argument binds `NULL`, so
  `LIMIT COALESCE(:limit, 20)` and `WHERE (:city IS NULL OR city = :city)`
  are the idioms for optional arguments. `limit` is clamped to 1–100.
- `result` — `"one"` returns the row (error if none); `"many"` returns
  `{ "items": [...], "count": n }`.
- `requiredScopes` — the bearer token must carry every scope listed.
  `scopes_supported` in `/.well-known/oauth-protected-resource` is derived
  from the catalog, so it always matches.
- `resources[]` expose a list tool as an MCP resource; `prompts[]` are
  user-message templates with `{{argument}}` placeholders.

The server validates the folder at startup and refuses to start on a bad
one, naming the file and tool: SQL that isn't a `SELECT`, SQL that doesn't
prepare against `schema.sql`, a required argument with no `:param`, a
duplicate name, a seed table the schema doesn't create.

## Adding a vertical

1. Copy `verticals/healthcare/` to `verticals/<name>/`.
2. Write `schema.sql` and `seed.json` for your data.
3. Write the tools in `vertical.json` — one `SELECT` each.
4. `VERTICAL=<name> docker compose up --build`.

`npm test` runs every tool of every folder under `verticals/` against its
own seed and fails on one that returns nothing.

## Kubernetes (Helm)

A chart lives in `helm/mcp-resource-server/`. No image is published for this
repo: build it from the `Dockerfile` (`docker build -t mcp-resource-server .`) and
make it available to your cluster, or set `image.repository` to your own registry path.

    helm install mcp helm/mcp-resource-server \
      --set ingress.enabled=true --set ingress.host=mcp.example.com \
      --set pingone.environmentId=<env-id> --set pingone.region=com

`resourceUri` (the audience inbound tokens must carry) defaults to
`https://<ingress.host>`; set it explicitly when you run without an ingress.
Set `pingone.issuer` (`https://auth.pingone.<region>/<env-id>/as`) to verify
token signatures; until then `strictAuth` decides whether unverifiable
tokens are accepted (see "Auth modes"). No Secrets are needed: the server
only verifies tokens. Ingress defaults are for an nginx controller
(`className: nginx-public`, buffering off, long read timeout — MCP streams
hold responses open).

Switch vertical without a new image:

    helm upgrade mcp helm/mcp-resource-server --reuse-values --set vertical=healthcare

Add a vertical without a new image — the three files go in values and are
mounted next to the built-in ones:

    verticals:
      retail:
        vertical.json: |
          { "name": "retail", "resourceName": "Retail MCP Server", "tools": [ ... ] }
        schema.sql: |
          CREATE TABLE IF NOT EXISTS orders ( ... );
        seed.json: |
          { "orders": [ ... ] }

    helm upgrade mcp helm/mcp-resource-server --reuse-values -f retail-values.yaml --set vertical=retail

The database is an `emptyDir` seeded at startup; set `persistence.enabled=true`
for a PVC if edits made to the database must survive a restart. If your
registry is private, create a pull secret and set `imagePullSecrets`.
`npm test` renders the chart with `helm template` and checks the manifests
when helm is installed.

## Banking tools (default)

| Tool | Arguments |
|---|---|
| `list_accounts` | — |
| `get_account` | `account_id` |
| `get_account_balance` | `account_id` |
| `list_transactions` | `account_id`, `limit?` |
| `search_transactions` | `query`, `limit?` |
| `list_cards` | — |
| `get_statement` | `account_id`, `period` (`YYYY-MM`) |
| `find_branches` | `city?`, `zip?` |

Seeded accounts: `ACC-001` checking, `ACC-002` savings, `ACC-003` money
market, `ACC-004` credit card; statements for `2026-06` and `2026-07`.

## Run from a clone

Needs Node 26 or newer.

    npm ci
    npm run build
    npm run doctor        # preflight: Node version, port, database folder (never prints a setting's value)
    npm start

A host run binds `127.0.0.1:7844` only. `GET /api/health` answers `demo-health/1`
(state, runtime `offline`, no detail) for the demo shelf. `npm test` runs the unit tests
and the repo's own gates.

## What to do if the port is taken

Host run: set `PORT` (for example `PORT=8091 npm start`). Docker: set `HOST_PORT`
(for example `HOST_PORT=8091 docker compose up --build -d`); the container port stays 7844 and
only the host side moves. Then use that port in the `curl` checks below.

## Verify it's running

Open http://localhost:7844/ in a browser for the status page: the vertical, how tokens are checked, the endpoints, the tools and the curl to start with. Or from a terminal:

    curl -s http://localhost:7844/api/health
    curl -s http://localhost:7844/health
    curl -s http://localhost:7844/.well-known/oauth-protected-resource

## Auth modes

Whether a token's signature is verified is decided by whether a JWKS source
is configured — not by `STRICT_AUTH`:

- **JWKS source set** (`PINGONE_ISSUER`, `PINGONE_JWKS_URI`, or
  `PINGONE_BASE_URL`) — every token is verified against your PingOne
  environment's keys and rejected on failure. `STRICT_AUTH` has no effect.
  Run this way once real tokens are flowing.
- **No JWKS source** — `STRICT_AUTH=false` (the shipped default) accepts a
  well-formed token with a console warning, so you can exercise every tool
  with a hand-made token before PingOne is wired up; `STRICT_AUTH=true`
  rejects every token instead. Do not leave the default reachable by more
  than you.

`.env.example` ships with all three JWKS variables commented out for that
reason — uncomment one when you have real tokens.

## Getting a bearer token

Every tool call needs a bearer token whose `aud` claim matches
`MCP_RESOURCE_SERVER_RESOURCE_URI` and whose `scope` claim covers the tool
you're calling (see `tools/list` for the authoritative, current list — it's
generated from this server's own registry).

**Local testing (`STRICT_AUTH=false`)** — any well-formed JWT with the right
claims works; the signature isn't checked.

```bash
node -e "
const b64 = s => Buffer.from(JSON.stringify(s)).toString('base64url');
const header = b64({alg:'none',typ:'JWT'});
const payload = b64({sub:'test-user',scope:'banking:read',aud:'your-resource-uri',exp:Math.floor(Date.now()/1000)+3600});
console.log(header+'.'+payload+'.');
"
```

(swap `aud` for your own `MCP_RESOURCE_SERVER_RESOURCE_URI` value, and
`scope` for whatever tool(s) you're testing)

**Real tokens (`STRICT_AUTH=true`)** — mint one from your PingOne
environment. A client-credentials grant against your PingOne token endpoint,
requesting this server's audience as the resource:

```bash
curl -s -X POST "https://auth.pingone.<region>/<env-id>/as/token" \
  -H "Content-Type: application/x-www-form-urlencoded" \
  -d "grant_type=client_credentials" \
  -d "client_id=<your PingOne worker app client id>" \
  -d "client_secret=<your PingOne worker app client secret>" \
  -d "scope=<space-separated scopes, e.g. banking:read>" \
  -d "resource=<MCP_RESOURCE_SERVER_RESOURCE_URI value>"
```

This requires that client's app to be authorized for this resource and
those scopes in PingOne (Applications → your app → Resources) — a
PingOne-side setup step this server doesn't do for you.

**Static token for a local gateway or inspector (opt-in)** — a trusted local
caller (a gateway's Static Token mode, or the PingOne MCP Inspector) can send
one fixed bearer instead of minting tokens. Set
`MCP_RESOURCE_SERVER_GATEWAY_STATIC_TOKEN` (32+ characters) and
`MCP_RESOURCE_SERVER_GATEWAY_STATIC_SCOPES` (comma-separated, default none —
a token without scopes can call no tool). That token skips every JWT check by
design: it names no user, so keep it long, keep it secret, and keep the
scope list as narrow as the caller needs.

## Calling a tool directly (sanity check)

```bash
TOKEN="<paste a token from above>"
curl -s -X POST http://localhost:7844/mcp \
  -H "Authorization: Bearer $TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"list_accounts","arguments":{}}}'
```

## Connecting an MCP client

The server speaks MCP over both WebSocket and HTTP (streamable, `POST /mcp`)
on the same port — `ws://localhost:7844` or `http://localhost:7844/mcp`.

**MCP Inspector** (the official dev tool — works with any server and lets
you set a manual header, so it's the most reliable way to test this one):

```bash
npx @modelcontextprotocol/inspector
```

Set Transport to "Streamable HTTP", URL to `http://localhost:7844/mcp`, and
add an `Authorization: Bearer <token>` header in the Inspector's connection
settings before connecting.

**Claude Desktop / Cursor / Windsurf** (static config, HTTP transport):

```json
{
  "mcpServers": {
    "mcp-resource-server": {
      "url": "http://localhost:7844/mcp",
      "transport": "http"
    }
  }
}
```

- Claude Desktop: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Cursor: `.cursor/mcp.json` in your project root
- Windsurf: `~/.codeium/windsurf/mcp_config.json`

These configs have no field for a static bearer token — when the client
calls a protected tool it reads `/.well-known/oauth-protected-resource`,
finds your PingOne environment as the authorization server, and prompts you
to sign in. That only works once your PingOne environment has an OAuth
client registered for that specific MCP client app, using the redirect URI
that client's own docs specify — a PingOne-side setup step outside this
server. Restart the client after editing its config.
