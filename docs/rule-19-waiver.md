# Rule 19 waiver — mcp-resource-server (owner decision, 2026-11-07)

Rule 19 of `STANDALONE-RULES.md` requires Mock mode, Real mode and a visible Mock / Real toggle in the header of every page, backed by `POST /api/mode` and `GET /api/info`. **mcp-resource-server is a headless, API-only Tool-tier app: an MCP server with no UI** (see `docs/talk-track.md`, "No UI, by design"). There is no page to put a toggle on, so rule 19 cannot pass, and its conformance result is an approved waiver by owner decision (2026-11-07). Precedent: `idjag-runner-LAB/docs/rule-19-waiver.md`.

What the lab does instead: it runs offline from its bundled SQLite and verticals, answers on loopback only, and protects its tools with a token (RFC 9728 metadata). There is no second runtime to switch to.

Scope: applies to rule 19 only. Every other conformance rule must still pass. If this lab ever gains a UI, this waiver ends and rule 19 applies in full.

## Amendment: the read-only status page (owner decision, 2026-12-05)

The server now answers `GET /` with a read-only status page (`src/landingPage.ts`), so the shelf's Open and the lab-proxy down page land on something instead of a blank 404. The owner chose this page over a full final-UI page, and kept the waiver for it:

- **Rule 19 stays waived.** The page has no controls. It shows the token check as a word (`MOCK` + "Signature not checked", `MOCK` + "Every token refused", or `REAL` + "Tokens verified"), read from the same settings `src/server/tokenValidator.ts` uses. Changing it means editing `.env` and restarting; there is still no runtime mode to switch.
- **Rule 22 (shared TopMenu) is waived for this page too.** The lab has no React build; the page is server-rendered HTML with a one-row header of 56 px.
- **Rule 30 (one palette) applies and passes.** `ui/standalone-ui.css` is vendored byte for byte from `AI-DEMO-Standalone/shared/standalone-ui.css` (pinned in `ui/standalone-ui.sha256`, checked by `tests/landingPage.test.ts`) and inlined, because the lab-proxy routes only the lab's root path. The page's own styles use the sheet's tokens, no literal colours.
- The page runs no script and fetches nothing (CSP `default-src 'none'; style-src 'unsafe-inline'`), and never prints a setting's value.

If the page gains a control (a mode switch, a form, a tool runner), this amendment ends and rules 19 and 22 apply in full.
