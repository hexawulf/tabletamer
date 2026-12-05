# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.5.0] - 2026-12-05

Lean production installs, money columns and React 19.

### Added

- **Money (currency) columns:** a column whose filled cells all parse as money
  with one shared marker (leading/trailing `$` `€` `£` `¥`, or an upper-case
  ISO 4217 code like `USD 12.50`; `,` thousands, `.` decimals; negatives
  `-$5.00` / `($5.00)`, and a bare `(5.00)` joins the column's currency) is
  typed `currency`. One parser (`parseMoneyValue`) drives detection, numeric
  sort, the summary (min/max/mean/median formatted with the column's symbol and
  2 decimals) and the number-range filter. Mixed currencies, European
  `1.234,56`, phone numbers, IPs and label columns such as `Day 1` or `(1)`
  footnotes stay `string` and are never misparsed;
  plain numbers are unchanged (still integer/decimal). The localStorage shape
  is unchanged (types are re-detected on restore), so no migration is needed.

### Changed

- **Lean production install:** `server/vite.ts` is split into `server/static.ts`
  (log + static serving, no Vite reference) and `server/viteDev.ts` (dev-only
  middleware that reaches Vite via a runtime `import("vite")` and loads
  `vite.config.ts` through vite's own `loadConfigFromFile`). The bundled
  `dist/index.js` therefore has no static top-level import of `vite`,
  `@vitejs/*` or `tailwindcss`, and production now needs only
  `npm ci --omit=dev --ignore-scripts`. Pinned by `tests/prod-bundle.test.ts`
  and a new CI job "Production install smoke (npm ci --omit=dev)" running
  `scripts/prod-install-smoke.sh`.
- **React 19:** react, react-dom, @types/react and @types/react-dom move to 19
  together (Dependabot PR #33). All current majors of wouter, the Radix
  primitives, lucide-react and @testing-library/react already peer-accept
  React 19, so no other major moved; no removed React API was in use.
- Dependency updates: tailwind-merge 3.7.2 (#30), lint-staged 17.6.3 (#32).
  eslint 10 (#31) and vitest 5 (#34) are NOT taken: eslint 10 peer-conflicts
  with eslint-plugin-react-hooks 5.2.0 (its major is ignored by design) and
  vitest 5 requires @types/node ^22/^24 (our pinned ^20 conflicts) — both would
  need a major outside the allowed set.

=======

### Fixed

- **390 px column-summary dialog:** below the `sm` breakpoint the summary now
  renders as wrapping cards instead of a sideways-scrolling table — the dialog
  and the page have `scrollWidth <= clientWidth` at 390 px in both themes
  (geometry E2E), and long values wrap instead of overflowing.
  \=======

### Changed

together. All current majors of wouter, the Radix primitives, lucide-react
and @testing-library/react already peer-accept React 19, so no other major
moved. No removed API was in use (no ReactDOM.render/string refs/propTypes on
function components/useRef() without an argument). Lint, tsc, 100 unit tests,
the full E2E suite incl. axe in both themes, and before/after screenshots of
every screen and dialog (1440 px and 390 px, light and dark) are identical;
the react-vendor chunk grows from 45.8 kB to 69.1 kB gzip (React 19's
react-dom production bundle), total client gzip ~140 kB -> ~165 kB.

## [1.4.0] - 2026-12-04

Column filters, column summary, duplicate removal; verifiable releases.

Tier S+ release: product depth, a published security audit, a tag-driven
release workflow with verifiable artifacts, a full E2E suite, and a
high-severity audit gate in CI.

### Added

- **Per-column filters:** contains / equals, numeric and date ranges, and
  empty / non-empty, AND-combined with the global search. Funnel button on
  every column header, a Filters menu with an active-count badge and
  clear-all.
- **Column summary dialog:** detected type, filled/empty count, distinct
  values, min/max/mean/median (type-aware, dates as ISO) and the top values
  per column.
- **Remove duplicate rows:** choose all or specific columns, see a live
  preview of how many rows would be removed, keep the first occurrence.
- **Release workflow** `.github/workflows/release.yml` on `v*` tags: a gate
  (full `npm audit --audit-level=high`, lint, tsc, Vitest, build, E2E on the
  production build, tag == package.json) runs before publishing; the release
  ships a dist tarball (asserted free of `.env*` and source maps), a CycloneDX
  SBOM and SHA256SUMS, attested with GitHub artifact attestation,
  `gh release create --verify-tag`, title "vX.Y.Z — summary", notes from this
  CHANGELOG. The same asset steps run as a dry run in CI on every PR, and
  `tests/release-workflow.test.ts` pins the contract.
- **Full E2E suite** (27 Playwright tests): load, search, typed sort, paging,
  edit, transforms, column visibility, exports with formula-escape check,
  persistence, the v1.3.2 stored-shape upgrade, the new features, keyboard
  shortcuts, axe WCAG 2.1 AA in both themes, and 390 px geometry checks.
- Published audit `docs/security/SECURITY_AUDIT_2026-12-04.md` (0 Critical,
  0 High, 0 open Medium); `SECURITY_AUDIT.md` is now a pointer to it.

### Fixed

- Audit TT-A-01 (Medium): a CSV header named `__proto__` / `constructor` /
  `prototype` (or a duplicate header) silently dropped the column and its
  values. Reserved and duplicate names are now renamed at parse time and on
  localStorage restore; no data is lost.
- Audit TT-A-02 (Medium): 5xx error responses no longer echo the internal
  error message to clients; details stay in the server log.
- Audit TT-A-03 (Low): the stored localStorage blob is size-capped before it
  is parsed on restore.
- WCAG 2.5.3: the upload drop zone no longer overrides its accessible name
  with an aria-label. WCAG 4.1.2: the toast close button and the rows-per-page
  select now have accessible names (found by the new axe E2E test).
- Public-repo hygiene: `ecosystem.config.cjs` resolves script/cwd from
  `__dirname` and the pm2 logs from `os.homedir()` (resolved production paths
  unchanged, pinned by `server/ecosystem.config.test.ts`); example-data IPs
  use the TEST-NET-3 range; no internal hostnames or non-fleet emails remain
  in tracked files.

### Changed

- CI's security job fails on any `high` or `critical` `npm audit` finding over
  the full dependency graph (the client bundle is built from devDependencies).
- The search box commits debounced (150 ms) so typing in large tables does not
  re-filter on every keystroke.
- localStorage saves carry `storageVersion: 2` (adds `columnFilters`); the
  v1.3.2 shape is migrated in place and never drops data.
- `SECURITY.md`: 1.4.x supported, private vulnerability reporting, link to the
  published audit.

### Security

- `npm audit` (full graph): 0 vulnerabilities.

## [1.3.2] - 2026-12-02

Dependency updates.

### Security

- Dev only: `vitest` and `@vitest/coverage-v8` 2.1.9 → 4.1.12. This removes the vulnerable `tinypool` (GHSA-5gmw-xhrv-c9v3, GHSA-85c8-ppgw-ccpr), `vitest` (GHSA-5xrq-8626-4rwp) and the old `vite` that vitest 2 brought in (GHSA-587h-7wmj-h5pm). `cross-spawn` 7.0.6 → 7.1.2 (GHSA-ghv9-86vm-4v8m). `npm audit`: 0 vulnerabilities. The production bundle is unchanged. (#27)

### Changed

- Dependabot ignores major updates of `typescript`, `vite`, `eslint-plugin-react-hooks` and `@testing-library/jest-dom`. Each is a planned migration, not a routine bump. (#27)
- Dependabot minor/patch group: `lucide-react` 1.74.0 → 1.84.0 (production), `postcss` 8.5.33 → 8.5.34, `typescript` 5.6.3 → 5.9.3, and `typescript-eslint` 8.73.0 → 8.74.0. (#28)

## [1.3.1] - 2026-11-24

Canonical teal UI refresh and repository audit cleanup.

### Changed

- **Canonical teal palette & slate surfaces:** Migrated UI accents from blue to
  the canonical 0xWulf teal palette (`#14B8A6` / `#0D9488` / `#0F766E` /
  `#2DD4BF`) on slate surfaces across light and dark modes, with WCAG 2.1 AA
  contrast on all primary (`5.55:1`), destructive (`6.42:1`), badge, and link
  controls.
- **Brand icons & favicons:** Replaced the header hamburger icon with the
  canonical rounded-square teal `TT` SVG logo (`public/favicon.svg`,
  `public/logo.svg`), regenerated all PNG/ICO favicon sizes, set
  `theme-color: #0d9488`, and removed `maximum-scale=1` so mobile pinch-zoom
  works.
- **About modal & attribution:** Updated developer attribution (`dc4aebc`) and
  streamlined the About modal with a compact header, 2-column feature grid, and
  current tech stack.
- **Table & mobile density:** Tightened cell padding for better desktop row
  visibility, kept mobile action buttons on a single row, added `Page X of Y`
  to mobile pagination, and listed `Ctrl+K` / `Esc` in the Keyboard Shortcuts
  dialog.
- **Bundle splitting:** Replaced object-form `manualChunks` with a function so
  `react-vendor` splits cleanly (eliminating the empty 0-byte chunk warning)
  and shrank total client JS by 26 kB (`table-vendor` -63.5%).

### Fixed

- **About modal off-screen clipping:** Added `max-h-[85vh] overflow-y-auto` to
  `DialogContent` so the modal header and `Close` button stay reachable on
  standard laptop and mobile viewports (guarded by a new Playwright E2E test).
- **Dark-mode 404 page:** Replaced hardcoded light-only `bg-gray-50` /
  `text-gray-900` classes and router boilerplate copy in `NotFound` with
  theme-aware tokens and a link back to TableTamer.
- **Dead Tailwind `primary-NNN` classes:** Replaced unconfigured
  `*-primary-{50..900}` classes so the `CSV Tool` pill, active sort arrows,
  dropzone highlights, and footer hovers render properly.
- **System-theme toggle:** Resolved `"system"` theme in `ThemeProvider` so the
  first toggle click always switches themes immediately.
- **Undeclared `nanoid` import:** Replaced `nanoid` in `server/vite.ts` with
  Node's built-in `crypto.randomUUID()`.

### Removed

- Dead files: `.codex`, `client/src/hooks/use-mobile.tsx`,
  `client/src/lib/queryClient.ts` (and unused `QueryClientProvider` wrapper).
- Unused dependencies: `@tanstack/react-query`, `@tailwindcss/typography`,
  `@vitejs/plugin-react`, and `bufferutil` (-42 lockfile packages; eliminates
  `postcss-selector-parser` dev advisories).
- Stale ESLint ignores/globs (`drizzle.config.ts`, `shared/**`) and internal
  hostname mentions in `README.md` and `tests/e2e/smoke.spec.ts`.

### Docs

- Updated `README.md` version badge and refreshed `screenshots/tabletamer.png`
  against the teal UI; updated `SECURITY.md` supported versions to `1.3.x`.

## [1.3.0] - 2026-11-20

Dependency majors from Dependabot (#13–#16), reviewed and fixed by hand.

### Changed

- **Tailwind CSS 3 → 4.3** (supersedes #13) with **tailwind-merge 3** (supersedes
  #15; v3 targets Tailwind 4 only). CSS-first config in `client/src/index.css`
  (`tailwind.config.ts` removed), `@tailwindcss/postcss` replaces
  `tailwindcss` + `autoprefixer`, `tw-animate-css` replaces the unmaintained
  `tailwindcss-animate`. Kept the v3 look on purpose: v3 sans font stack, button
  `cursor: pointer`, gray-400 placeholders, v3 border colour. Checked against
  v3 with pixel diffs of 14 UI states (light/dark × empty, table, cell edit,
  columns, export, shortcuts, about) at 1280 and 768 px: identical.
- **Express 4 → 5.3** (supersedes #16): path-to-regexp v8 wildcard syntax
  (`/api/{*splat}`, `/assets/{*splat}`, SPA fallback without `"*"`); routing is
  unchanged. Production `npm audit` is now 0 (the `qs` advisories are gone).
- **lucide-react 0.453 → 1.74** (supersedes #14): brand icons were removed in 1.x,
  so the header GitHub icon is now a local `GithubIcon` with the same paths.
- 18 minor/patch updates (#12), incl. Playwright 1.65, esbuild 0.28, Radix,
  helmet 8.3, papaparse 5.7.

### Fixed

- Footer and About showed a hardcoded, stale version (v1.1.2). The version
  now comes from `package.json` at build time (`__APP_VERSION__`).
- The upgrade tool turned the pagination Button `variant="outline"` into
  `"outline-solid"`; reverted (caught by `tsc`).
- Empty state: removed a `mt-4` that v4's `space-y` would have added on top of
  the 24 px gap. Footer links use `gap-x-4`, so a wrapped line on phones is no
  longer indented.

## [1.2.1] - 2026-11-20

### Fixed

- TT-11: the public site no longer sends `X-Content-Type-Options`,
  `X-Frame-Options` and `X-XSS-Protection` twice. The duplicates came from the
  edge nginx vhost (now removed); helmet's single copies remain
  (`X-XSS-Protection: 0`). The live e2e run no longer expects this test to fail.

## [1.2.0] - 2026-11-20

### Added

- Playwright smoke test (`npm run test:e2e`, 6 tests, headless Chromium)
  against the production build (`node dist/index.js`): health check, CSP and
  security headers, example data + search, CSV upload without value coercion,
  `/api/*` and missing `/assets/*` 404s. Runs as its own CI job.
  `npm run test:e2e:live` runs the same suite against tabletamer.piapps.dev.
- `.github/dependabot.yml`: weekly npm (minor/patch grouped) and
  GitHub Actions updates.
- `SECURITY.md`: supported versions, private reporting, security architecture.

### Changed

- CI: all actions pinned to full commit SHAs on their Node 24 releases
  (checkout v7.0.1, setup-node v7.1.0, upload-artifact v7.0.2);
  `permissions: contents: read`, `persist-credentials: false`, concurrency
  cancel, job timeouts; audit job on Node 24.

### Known issues

- TT-11: the edge nginx vhost repeats headers helmet already sends
  (`X-Content-Type-Options`, `X-Frame-Options`, `X-XSS-Protection`). Fixed
  in 1.2.1.

## [1.1.2] - 2026-11-18

### Removed

- Unused server dependencies `cors` and `express-rate-limit` (and `@types/cors`).
  The server stopped importing them in 1.1.0 (TT-09). No change in behaviour.

### Docs

- README: health check and deploy verification steps.

## [1.1.1] - 2026-11-18

### Fixed

- The server did not start listening under pm2 (v1.1.0 regression from TT-09):
  the "run directly" check compared `import.meta.url` with `process.argv[1]`,
  which is pm2's wrapper script. It now starts unless Vitest imports it.

## [1.1.0] - 2026-11-18

Audit 2026-11-18 (findings TT-01…TT-10).

### Fixed

- Loading a large CSV no longer crashes the app when browser storage is full;
  the table stays usable and a toast explains it will not be restored (TT-01).
- CSV values are no longer silently coerced on load (leading zeros, long IDs,
  `1e3`, `TRUE` are preserved); export round-trips unchanged (TT-02).
- Rows with a different number of fields are loaded with a warning instead of
  rejecting the whole file (TT-03).
- Sorting is type-aware and stable; empty cells always sort last; slash dates
  are read day-first (TT-04).
- An edited cell keeps its place until the next sort (TT-08).
- CSV export escapes cells starting with `= + - @` so spreadsheets do not run
  them as formulas (TT-08).
- Dark-mode and export keyboard shortcuts moved off Ctrl+D / Ctrl+E (TT-10).

### Changed

- Server: dropped CORS, the no-op API rate limiter and the request logger;
  `/api/*` returns a JSON 404; binds `127.0.0.1`; `x-powered-by` off (TT-09).
- Tooling: ESLint flat config, Vitest tests, CI on Node 22 and 24 (TT-05).

### Removed

- Unused server/auth/DB packages and dead files (Replit template leftovers),
  unused shadcn UI components (TT-06, TT-07).

## [1.0.0] - 2025-05-13

### Initial Release

- CSV file upload with drag-and-drop
- Table display with pagination
- Row sorting and filtering
- Column management
- Export to CSV/JSON
- Light/dark theme toggle
- Keyboard shortcuts for power users
- Inline cell editing with text transformations
- Error boundary for graceful error handling
- Local storage persistence
