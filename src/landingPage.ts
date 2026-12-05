/**
 * GET / — a read-only status page for people who open this server in a browser
 * (the shelf's Open button, the lab-proxy down page's reload).
 *
 * The server is an API (MCP over HTTP and WebSocket); this page only says what it
 * is, which vertical it serves, how tokens are checked and how to connect. It runs
 * no script and fetches nothing: the shared stylesheet is inlined so the page also
 * renders behind the lab-proxy, which routes only the lab's root path.
 *
 * It never prints a setting's value: the token check is shown as a mode word, not
 * as the issuer or JWKS URL it came from.
 */
import fs from 'fs';
import path from 'path';
import type { McpToolDef, PromptDef, ResourceDef } from './vertical/types';

// Vendored byte for byte from AI-DEMO-Standalone/shared/standalone-ui.css and pinned
// in ui/standalone-ui.sha256 (tests/landingPage.test.ts). Never edit the copy.
const CSS_PATH = path.join(__dirname, '..', 'ui', 'standalone-ui.css');
let sharedCss: string | null = null;
function loadSharedCss(): string {
  if (sharedCss === null) sharedCss = fs.readFileSync(CSS_PATH, 'utf8');
  return sharedCss;
}

export type AuthMode = 'verified' | 'refused' | 'unverified';

/** How a bearer token is checked, read the same way tokenValidator.ts reads it. */
export function authMode(env: NodeJS.ProcessEnv = process.env): AuthMode {
  const jwks = env.PINGONE_JWKS_URI || env.PINGONE_ISSUER || env.PINGONE_BASE_URL;
  if (jwks) return 'verified';
  return env.STRICT_AUTH === 'true' ? 'refused' : 'unverified';
}

const MODE_TEXT: Record<AuthMode, { mode: 'real' | 'mock'; chip: string; tone: string; line: string }> = {
  verified: {
    mode: 'real',
    chip: 'Tokens verified',
    tone: 'ok',
    line: "Real: every token's signature is checked against your PingOne environment's keys, and a token that fails is refused.",
  },
  refused: {
    mode: 'mock',
    chip: 'Every token refused',
    tone: 'deny',
    line: 'STRICT_AUTH is on but no PingOne keys are configured, so no token can be verified and every tool call is refused. Set PINGONE_ISSUER, PINGONE_JWKS_URI or PINGONE_BASE_URL in .env.',
  },
  unverified: {
    mode: 'mock',
    chip: 'Signature not checked',
    tone: 'wait',
    line: 'Mock: no PingOne keys are configured, so a well-formed token with the right audience and scope is accepted without a signature check (the server logs a warning). Keep it on this machine.',
  },
};

export function escapeHtml(s: unknown): string {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));
}

export interface LandingInput {
  verticalName: string;
  resourceName: string;
  resourceUri: string;
  tools: McpToolDef[];
  resources: ResourceDef[];
  prompts: PromptDef[];
  mode: AuthMode;
}

const BASE = 'http://localhost:7844';
const count = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

export function renderLanding(i: LandingInput): string {
  const m = MODE_TEXT[i.mode];
  const e = escapeHtml;
  const toolRows = i.tools
    .map((t) => `<tr><td data-label="Tool"><code>${e(t.name)}</code></td><td data-label="What it does">${e(t.description)}</td><td data-label="Scope">${t.requiredScopes.map((s) => `<code>${e(s)}</code>`).join(' ')}</td><td data-label="Access">${t.readOnly ? 'Read' : 'Write'}</td></tr>`)
    .join('');
  const resourceItems = i.resources.map((r) => `<li><code>${e(r.uriTemplate || r.uri)}</code>: ${e(r.description)}</li>`).join('');
  const promptItems = i.prompts.map((p) => `<li><code>${e(p.name)}</code>: ${e(p.description)}</li>`).join('');
  const listCall = `curl -s -X POST ${BASE}/mcp \\\n  -H "Authorization: Bearer $TOKEN" -H "Content-Type: application/json" \\\n  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>MCP resource server</title>
<style>${loadSharedCss()}</style>
<style>
  body { margin: 0; padding: 0; background: var(--bg-lab); }
  .rs-bar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--s-2) var(--s-3); min-height: 56px; max-height: 64px; box-sizing: border-box; padding: var(--s-2) var(--s-4); background: var(--box-dark); color: var(--on-box); overflow: hidden; }
  .rs-bar h1 { margin: 0; font-size: 1.25rem; color: var(--on-box); overflow-wrap: anywhere; }
  .rs-main { max-width: 1100px; margin: 0 auto; padding: var(--s-4); display: grid; gap: var(--s-4); }
  .rs-main h2 { margin: 0; font-size: 1.1rem; }
  .rs-main p { margin: 0; color: var(--text-body); }
  .rs-table { width: 100%; border-collapse: collapse; font-size: var(--fs-sm); }
  .rs-table th, .rs-table td { text-align: left; vertical-align: top; padding: 6px 8px; border-bottom: 1px solid var(--hairline); overflow-wrap: anywhere; }
  .rs-table th { color: var(--muted); font-weight: var(--w-semi); }
  .rs-scroll { overflow-x: auto; }
  .rs-list { margin: 0; padding-left: 1.2rem; display: grid; gap: 4px; color: var(--text-body); font-size: var(--fs-sm); }
  pre.rs-code { margin: 0; }
  pre.rs-code .ln { white-space: pre-wrap; overflow-wrap: anywhere; }
  /* Phone: each table row becomes a stacked block with its column name, so no word is split into fragments. */
  @media (max-width: 640px) {
    .rs-table thead { display: none; }
    .rs-table tr { display: block; padding: var(--s-2) 0; border-bottom: 1px solid var(--hairline); }
    .rs-table td { display: block; border: 0; padding: 2px 0; overflow-wrap: normal; word-break: normal; }
    .rs-table td code { overflow-wrap: anywhere; }
    .rs-table td[data-label]::before { content: attr(data-label) ": "; color: var(--muted); font-weight: var(--w-semi); }
  }
</style>
</head>
<body>
<header class="rs-bar">
  <h1>MCP resource server</h1>
  <span class="mode-chip" data-mode="${m.mode}" data-testid="mode-chip">${m.mode === 'real' ? 'REAL' : 'MOCK'}</span>
</header>
<main class="rs-main">
  <section class="card" aria-labelledby="what">
    <div class="card__head"><h2 id="what">What this is</h2><span class="chip" data-tone="${m.tone}" data-testid="auth-chip">${e(m.chip)}</span></div>
    <p>An MCP server built from files: the <b>${e(i.verticalName)}</b> vertical's tools, resources and prompts, answered from this server's own SQLite database. It is an API, so this page is only a summary; MCP clients connect to <code>/mcp</code>.</p>
    <p data-testid="auth-line">${e(m.line)}</p>
    <dl class="kv">
      <dt>Vertical</dt><dd>${e(i.verticalName)} (${count(i.tools.length, 'tool')}, ${count(i.resources.length, 'resource')}, ${count(i.prompts.length, 'prompt')})</dd>
      <dt>Resource name</dt><dd>${e(i.resourceName)}</dd>
      <dt>Token audience</dt><dd><code>${e(i.resourceUri)}</code></dd>
    </dl>
  </section>

  <section class="card" aria-labelledby="endpoints">
    <h2 id="endpoints">Endpoints</h2>
    <div class="rs-scroll"><table class="rs-table">
      <thead><tr><th>Method</th><th>Path</th><th>What it does</th></tr></thead>
      <tbody>
        <tr><td data-label="Method">POST</td><td data-label="Path"><code>/mcp</code></td><td data-label="What it does">MCP over HTTP (JSON-RPC). Needs a bearer token.</td></tr>
        <tr><td data-label="Method">WebSocket</td><td data-label="Path"><code>/</code></td><td data-label="What it does">MCP over WebSocket, same tools and checks. Needs a bearer token.</td></tr>
        <tr><td data-label="Method">GET</td><td data-label="Path"><code>/.well-known/oauth-protected-resource</code></td><td data-label="What it does">RFC 9728 metadata: audience and scopes.</td></tr>
        <tr><td data-label="Method">GET</td><td data-label="Path"><code>/api/health</code></td><td data-label="What it does">Health for the Demo Shelf (demo-health/1).</td></tr>
        <tr><td data-label="Method">GET</td><td data-label="Path"><code>/health</code></td><td data-label="What it does">Older status: service, vertical, audience.</td></tr>
      </tbody>
    </table></div>
  </section>

  <section class="card" aria-labelledby="tools">
    <h2 id="tools">Tools</h2>
    <div class="rs-scroll"><table class="rs-table" data-testid="tool-table">
      <thead><tr><th>Tool</th><th>What it does</th><th>Scope</th><th>Access</th></tr></thead>
      <tbody>${toolRows}</tbody>
    </table></div>
    ${resourceItems ? `<h2>Resources</h2><ul class="rs-list">${resourceItems}</ul>` : ''}
    ${promptItems ? `<h2>Prompts</h2><ul class="rs-list">${promptItems}</ul>` : ''}
  </section>

  <section class="card" aria-labelledby="connect">
    <h2 id="connect">Connect</h2>
    <p>From this machine (the Docker default port is 7844; use your own if you set <code>HOST_PORT</code>). The README's "Getting a bearer token" section shows how to make <code>$TOKEN</code>: its <code>aud</code> must be the token audience above and its <code>scope</code> must cover the tool.</p>
    <div class="well code"><pre class="rs-code"><span class="ln">curl -s ${BASE}/.well-known/oauth-protected-resource</span></pre></div>
    <div class="well code"><pre class="rs-code"><span class="ln">${e(listCall)}</span></pre></div>
    <p>The Postman collection in the repo's <code>postman/</code> folder runs every tool.</p>
  </section>
</main>
</body>
</html>
`;
}

/** Headers for the page: no script, nothing fetched, never framed. */
export const LANDING_HEADERS = {
  'Content-Type': 'text/html; charset=utf-8',
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
} as const;
