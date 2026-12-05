<div align="center">

<img src="public/android-chrome-192x192.png" alt="TableTamer logo" width="72" />

# TableTamer

**Drop in a CSV. Search, sort, filter, summarise, clean and export it — all in your browser.**

[![Live demo](https://img.shields.io/badge/live-tabletamer.piapps.dev-0D9488?style=for-the-badge)](https://tabletamer.piapps.dev)

[![Release](https://img.shields.io/github/v/release/hexawulf/tabletamer?color=0D9488)](https://github.com/hexawulf/tabletamer/releases/latest)
[![CI](https://github.com/hexawulf/tabletamer/actions/workflows/ci.yml/badge.svg)](https://github.com/hexawulf/tabletamer/actions/workflows/ci.yml)
![React 19](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=black)
![Vite 7](https://img.shields.io/badge/Vite-7-646CFF?logo=vite&logoColor=white)
![Node 22+](https://img.shields.io/badge/node-%E2%89%A522-339933?logo=node.js&logoColor=white)
[![MIT](https://img.shields.io/badge/license-MIT-green)](LICENSE)

</div>

![TableTamer showing the example data set, sorted by the amount column](screenshots/tabletamer.png)

No account, no upload, no database. Open the [live app](https://tabletamer.piapps.dev),
drag a `.csv` onto the page or click **Try with example data**, and start working.

## Features

|                      |                                                                                                                                                     |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| 🔎 **Explore**       | Search all columns at once. Sort by number, date or money — stable, with empty cells always last. Resize, hide and page through columns.            |
| 🧮 **Understand**    | The **Summary** shows each column's type, filled / empty / distinct counts, min · max · mean · median and its top values.                           |
| 🎯 **Filter**        | Per-column filters: contains, equals, number / date / money ranges, empty or not. They combine with the search.                                     |
| 💵 **Money columns** | `$1,200.00`, `-$5.00`, `($5.00)`, `5.00€`, `USD 12.50` are read as money: they sort numerically, get a formatted summary and work in range filters. |
| 🧹 **Clean**         | Edit any cell, apply UPPER / lower / Title Case, and remove duplicate rows (on all or chosen columns, with a preview).                              |
| 📤 **Export**        | Save the filtered view as CSV or JSON, or copy it as JSON. Formula-like cells (`=`, `+`, `-`, `@`) are escaped in CSV.                              |
| 🌗 **Comfort**       | Light and dark theme, keyboard shortcuts, a phone layout, and your last table comes back after a reload.                                            |

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="screenshots/summary.png" alt="Column summary dialog with min, max, mean, median and top values" /></td>
    <td width="50%"><img src="screenshots/filter.png" alt="Range filter on the money column amount" /></td>
  </tr>
  <tr>
    <td align="center"><sub>Column summary — money stats formatted with the column's symbol</sub></td>
    <td align="center"><sub>Range filter on a money column</sub></td>
  </tr>
</table>

<p align="center">
  <img src="screenshots/mobile.png" alt="TableTamer on a 390 px phone screen" width="240" />
  &nbsp;&nbsp;
  <img src="screenshots/mobile-summary.png" alt="Column summary as cards on a phone" width="240" />
</p>

## Your data stays with you

- Files are parsed **in your browser** (PapaParse). The server only delivers the app.
- Values are kept exactly as written: leading zeros, long IDs, `1e3` and `TRUE` survive a round trip.
- The current table lives in `localStorage`. If a file is too big for it, the table still works and tells you it will not be restored.
- No accounts, no analytics, no tracking.

## Quick start

Requires **Node.js 22+**.

```bash
git clone https://github.com/hexawulf/tabletamer.git
cd tabletamer
npm ci
npm run dev            # http://127.0.0.1:5000 with hot reload
```

| Command                          | Does                                                                 |
| -------------------------------- | -------------------------------------------------------------------- |
| `npm run build`                  | Client → `dist/public`, server → `dist/index.js`                     |
| `npm start`                      | Run the production build                                             |
| `npm test`                       | Vitest unit and contract tests                                       |
| `npm run test:e2e`               | Playwright E2E (incl. axe, both themes) against the production build |
| `npm run lint` · `npm run check` | ESLint · TypeScript                                                  |

## Deploy

The server bundle has no build-time dependencies, so production runs on a lean install.

```bash
git pull --ff-only origin main
npm ci --ignore-scripts && npm run build     # the build needs the dev dependencies
npm ci --omit=dev --ignore-scripts           # then keep only what dist/index.js needs
pm2 startOrReload ecosystem.config.cjs
curl -s http://127.0.0.1:5000/healthz        # {"status":"ok","service":"tabletamer"}
```

Or skip the build: unpack the `dist/` tarball from a [release](https://github.com/hexawulf/tabletamer/releases)
and run the `--omit=dev` install next to it.

`PORT` (5000), `HOST` (127.0.0.1), `NODE_ENV` and `LOG_FILE_PATH` are read from the environment;
`ecosystem.config.cjs` sets the first three for pm2. Keep the app behind a TLS reverse proxy. Hashed assets
are served `immutable`, `index.html` `no-cache`, and Helmet sets the security headers.

## Keyboard shortcuts

`Ctrl/Cmd + F` search · `Ctrl/Cmd + M` columns · `Ctrl/Cmd + K` shortcuts · `Alt + Shift + E` export CSV ·
`Alt + Shift + D` theme · `←` / `→` page · `Esc` clear search

## Quality and security

- **CI on every PR:** lint, type check, unit tests on Node 22 and 24, Playwright E2E, production audit,
  a lean-install smoke test and a release dry run. Actions are SHA-pinned with least privilege.
- **Releases** come only from signed `v*` tags. Each one ships a `dist/` tarball, a CycloneDX SBOM and
  `SHA256SUMS` with GitHub artifact attestation, after an audit gate:

  ```bash
  sha256sum -c SHA256SUMS
  gh attestation verify tabletamer-vX.Y.Z.tar.gz --repo hexawulf/tabletamer
  ```

- Security policy: [SECURITY.md](SECURITY.md) · latest audit: [docs/security](docs/security/) ·
  history: [CHANGELOG.md](CHANGELOG.md)

## Built with

React 19 · TypeScript · Vite 7 · Tailwind CSS 4 · Radix UI · PapaParse · Express 5 · Helmet ·
Vitest · Playwright · esbuild

## License

[MIT](LICENSE) © Erling Wulf Weinreich (0xWulf) · [dev@0xwulf.dev](mailto:dev@0xwulf.dev)
