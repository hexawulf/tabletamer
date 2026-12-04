# Security Audit — TableTamer — 2026-12-04

**Scope:** all tracked application, workflow, dependency and configuration files of
`hexawulf/tabletamer` at `integration/s-plus-1.4.0` (base `main` = `51989be`, v1.3.2), plus the
read-only public site. **Method:** layer-by-layer review of the CSV parse path, rendering, storage,
server, supply chain and CI; every finding verified with a runnable repro or test before rating;
each fix has a failing-first regression test. **Result: 0 Critical, 0 High, 2 Medium (fixed),
2 Low (1 fixed, 1 accepted), 0 open.**

| Severity | Findings | Status                          |
| -------- | -------: | ------------------------------- |
| Critical |        0 | —                               |
| High     |        0 | —                               |
| Medium   |        2 | both fixed in this release      |
| Low      |        2 | 1 fixed, 1 accepted with reason |
| Info     |        1 | noted                           |

## 1. Findings

### [MEDIUM] TT-A-01 — Reserved CSV header names silently drop a column and its data

- **Location:** `client/src/context/TableContext.tsx` (`getColumnsFromRows`, `loadCSV`, restore effect); root cause in PapaParse's plain-object row assignment.
- **Verified repro:** `Papa.parse("__proto__,name\npolluted,alice\n", {header:true})` yields rows whose `Object.keys` are `["name"]` only — the `__proto__` column and all its values vanish (`hasOwnProperty("__proto__")` false, `Object.prototype` not polluted). Same class of problem for stored blobs: `JSON.parse('{"__proto__":...}')` creates a real own property that later `acc[column] = ...` writes cannot address.
- **Impact:** silent data loss on load/restore (integrity), not a prototype-pollution exploit (assignment of a string to `__proto__` is a no-op). Rated Medium because user data disappears without any warning.
- **Fix:** `client/src/lib/safeColumns.ts` — `transformHeader` renames reserved (`__proto__`, `constructor`, `prototype`) and duplicate headers at parse time; stored columns are sanitized and row keys remapped with `Object.defineProperty` on restore. No data is dropped.
- **Regression tests:** `client/src/lib/safeColumns.test.ts`, `client/src/context/TableContext.security.test.tsx` — fail on the pre-fix code (evidence in the run log), pass after.

### [MEDIUM] TT-A-02 — Error handler returned `err.message` to clients

- **Location:** `server/index.ts` error middleware (was inline in `buildServer`).
- **Impact:** a 5xx (e.g. a failed `sendFile`) echoed the internal error message — potentially file-system paths — in the JSON body. Details belong in logs only.
- **Fix:** exported `errorHandler`; 4xx keep their safe client-facing message, 5xx return a generic `Internal Server Error`; full message + stack stay in the winston log.
- **Regression test:** `server/error-leak.test.ts` — fails pre-fix, passes after.

### [LOW] TT-A-03 — Unbounded `JSON.parse` of the stored blob on restore

- **Location:** `TableContext.tsx` restore effect.
- **Fix:** size cap (`MAX_STORED_CHARS` = 4 MB, above any storable table given the ~5 MB browser quota) before parsing; oversized or corrupt entries are removed without crashing.
- **Regression test:** in `TableContext.security.test.tsx`.

### [LOW] Accepted — `document.execCommand("copy")` clipboard fallback

- **Location:** `TableContext.tsx` `copyToClipboard`. Only reached when `navigator.clipboard` is unavailable (non-secure context). Deprecated but functional; removing it would break copy on plain-HTTP origins. Accepted, revisit if the app ever requires secure context.

### [INFO] Dev-graph advisories from the 2026-11-28 vault audit no longer apply

v1.3.2 moved vitest 2.1.9 → 4.1.12 and cross-spawn → 7.1.2; full `npm audit` (including dev) now reports **0 vulnerabilities** on this branch. CI gates on `--audit-level=high` over the full graph (see `.github/workflows/ci.yml`).

## 2. Layers covered (all verified, no finding left unverified)

| Layer                                | Result                                                                                                                                                                                                                                                                                          |
| ------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CSV parsing / untrusted file content | Ragged rows warn, no reject (TT-03); no value coercion (TT-02); formula escaping on export (`escapeFormulae`, covers `= + - @ \t \r`); reserved/duplicate headers fixed (TT-A-01); huge files stream-parse (100k rows / 6.4 MB ≈ 2.3 s, no crash)                                               |
| Rendering / XSS                      | No `dangerouslySetInnerHTML`, `innerHTML`, `eval`, `new Function`, `document.write` anywhere in `client/` or `server/` (grep evidence); React escapes all cell text and the `title` attribute; CSP `script-src 'self'`, no `'unsafe-eval'`, no inline scripts                                   |
| Storage                              | Quota guard (TT-01); v1→v2 versioned migration that never drops data; reserved-name sanitize + remap on restore (TT-A-01); size cap before parse (TT-A-03)                                                                                                                                      |
| Server                               | helmet CSP + headers in production; `x-powered-by` off; `/api/*` JSON 404; missing `/assets/*` 404; static serving path-traversal-safe (Express); SPA fallback serves only `index.html`; 5xx bodies sanitized (TT-A-02); binds `127.0.0.1` behind nginx                                         |
| Supply chain                         | Actions SHA-pinned with version comments, `persist-credentials: false`, top-level `contents: read`, least-privilege job scopes, concurrency + timeouts; Dependabot npm + actions; audit gate on high over the full graph; release workflow gated and attested (see `release.yml` contract test) |
| Secrets                              | No `.env` handling beyond `.env.example`; targeted greps of tracked files and reachable history found no tokens/keys; public-repo leak fixes in `ecosystem.config.cjs` and docs are tracked separately (hygiene item)                                                                           |

## 3. Out of scope

Live deployment internals on the edge host (nginx/Cloudflare/pm2) — read-only checks only.
Git history rewrite for pre-existing mentions — reported, not rewritten.
