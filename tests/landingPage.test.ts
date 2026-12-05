'use strict';

/**
 * GET / status page (src/landingPage.ts). Before it, the root answered 404, so the
 * shelf's Open showed a blank page and the lab-proxy down page never reloaded.
 */

import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import os from 'os';
import path from 'path';
import type { AddressInfo } from 'net';
import { authMode, escapeHtml, renderLanding } from '../src/landingPage';

const ROOT = path.join(__dirname, '..');

describe('vendored shared stylesheet', () => {
  it('matches its pin in ui/standalone-ui.sha256 (never hand-edit the copy)', () => {
    const [pin, name] = fs.readFileSync(path.join(ROOT, 'ui', 'standalone-ui.sha256'), 'utf8').trim().split(/\s+/);
    expect(name).toBe('standalone-ui.css');
    const sha = crypto.createHash('sha256').update(fs.readFileSync(path.join(ROOT, 'ui', 'standalone-ui.css'))).digest('hex');
    expect(sha).toBe(pin);
  });

  it('is copied into the runtime image', () => {
    expect(fs.readFileSync(path.join(ROOT, 'Dockerfile'), 'utf8')).toMatch(/^COPY ui\/ \.\/ui\/$/m);
  });
});

describe('authMode', () => {
  it('is verified when any JWKS source is set, whatever STRICT_AUTH says', () => {
    for (const k of ['PINGONE_JWKS_URI', 'PINGONE_ISSUER', 'PINGONE_BASE_URL']) {
      expect(authMode({ [k]: 'https://issuer.example' })).toBe('verified');
      expect(authMode({ [k]: 'https://issuer.example', STRICT_AUTH: 'true' })).toBe('verified');
    }
  });
  it('is refused with STRICT_AUTH=true and no JWKS source, unverified otherwise', () => {
    expect(authMode({ STRICT_AUTH: 'true' })).toBe('refused');
    expect(authMode({})).toBe('unverified');
    expect(authMode({ STRICT_AUTH: 'false' })).toBe('unverified');
  });
});

describe('renderLanding', () => {
  const base = {
    verticalName: 'banking',
    resourceName: 'Banking MCP',
    resourceUri: 'mcp-resource-server.example',
    tools: [{ name: 'get_accounts', description: 'List accounts', inputSchema: {}, requiredScopes: ['banking:read'], readOnly: true }],
    resources: [],
    prompts: [],
  };

  it('labels each mode with a word and the matching chip', () => {
    expect(renderLanding({ ...base, mode: 'verified' })).toMatch(/data-mode="real"[^>]*>REAL</);
    expect(renderLanding({ ...base, mode: 'unverified' })).toMatch(/data-mode="mock"[^>]*>MOCK</);
    expect(renderLanding({ ...base, mode: 'refused' })).toContain('data-tone="deny"');
    expect(renderLanding({ ...base, mode: 'unverified' })).toContain('Signature not checked');
  });

  it('escapes vertical text, so a hostile tool description cannot inject markup', () => {
    const html = renderLanding({
      ...base,
      mode: 'unverified',
      tools: [{ ...base.tools[0], name: 'x"><script>alert(1)</script>', description: '<img src=x onerror=alert(1)>' }],
    });
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;script&gt;');
    expect(escapeHtml(`<a href="'&">`)).toBe('&lt;a href=&quot;&#39;&amp;&quot;&gt;');
  });

  it('wraps a very long name instead of overflowing (overflow-wrap on the cells)', () => {
    const html = renderLanding({ ...base, mode: 'unverified', tools: [{ ...base.tools[0], name: 'a'.repeat(120) }] });
    expect(html).toContain('a'.repeat(120));
    expect(html).toMatch(/\.rs-table th, \.rs-table td \{[^}]*overflow-wrap: anywhere/);
  });

  it('shows an empty vertical without a broken table', () => {
    const html = renderLanding({ ...base, mode: 'unverified', tools: [] });
    expect(html).toContain('0 tools, 0 resources, 0 prompts');
    expect(renderLanding({ ...base, mode: 'unverified' })).toContain('1 tool, 0 resources');
    expect(html).not.toContain('<h2>Resources</h2>');
  });
});

describe('GET / on the running server', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rs-landing-'));
  let server: http.Server;
  let url: string;

  beforeAll(async () => {
    process.env.VERTICAL_DB_PATH = path.join(tmpDir, 'banking.db');
    process.env.MCP_RESOURCE_SERVER_RESOURCE_URI = 'mcp-resource-server.ping.demo';
    process.env.PORT = '0';
    // A JWKS source is set: the page must say Real and must never print the value.
    process.env.PINGONE_ISSUER = 'https://landing-secret-issuer.invalid/as';
    delete process.env.HOST;
    const mod = await import('../src/index');
    server = (mod as unknown as { httpServer: http.Server }).httpServer;
    await new Promise<void>((resolve) => (server.listening ? resolve() : server.once('listening', () => resolve())));
    url = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });

  afterAll(async () => {
    delete process.env.PINGONE_ISSUER;
    await new Promise<void>((resolve) => server.close(() => resolve()));
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('answers 200 HTML with a script-free CSP, every tool listed and no setting value', async () => {
    const res = await fetch(`${url}/`);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/html; charset=utf-8');
    expect(res.headers.get('content-security-policy')).toContain("default-src 'none'");
    expect(res.headers.get('content-security-policy')).not.toContain('script-src');
    const html = await res.text();
    expect(html).toContain('<title>MCP resource server</title>');
    expect(html).toContain('data-mode="real"');
    expect(html).not.toContain('landing-secret-issuer');
    expect(html).not.toMatch(/<script/i);
    const { ALL_TOOLS } = await import('../src/tools/registry');
    expect(ALL_TOOLS.length).toBeGreaterThan(0);
    for (const t of ALL_TOOLS) expect(html).toContain(`<code>${escapeHtml(t.name)}</code>`);
  });

  it('answers a query string and HEAD the same way, and leaves the other routes alone', async () => {
    expect((await fetch(`${url}/?from=shelf`)).status).toBe(200);
    const head = await fetch(`${url}/`, { method: 'HEAD' });
    expect(head.status).toBe(200);
    expect(await head.text()).toBe('');
    expect((await fetch(`${url}/api/health`)).status).toBe(200);
    expect((await fetch(`${url}/index.html`)).status).toBe(404);
    expect((await fetch(`${url}/`, { method: 'POST' })).status).toBe(404);
  });
});
