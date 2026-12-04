# Security notes

TableTamer is a browser-only CSV tool. All table data stays in the user's
browser (`localStorage`, key `tableTamerData`); nothing is uploaded. The Express
server only serves the built static client and a `/healthz` check — there is no
API, database, authentication or user data on the server.

Hardening in place:

- CSV export escapes cells starting with `= + - @` (`escapeFormulae`) so a
  crafted CSV cannot run as a formula when the export is opened in a spreadsheet.
- PapaParse does not coerce values on load, so no silent data change.
- Reserved CSV header names (`__proto__`, `constructor`, `prototype`) and
  duplicate headers are renamed, never dropped.
- `helmet` sets security headers; `x-powered-by` is off; the server binds to
  `127.0.0.1` behind nginx; 5xx error bodies are generic.
- CI runs a full `npm audit --audit-level=high` (dev graph included, because
  the client bundle is built from devDependencies) and fails on any finding.

The published audit report is
[docs/security/SECURITY_AUDIT_2026-12-04.md](docs/security/SECURITY_AUDIT_2026-12-04.md)
(0 Critical / 0 High / 0 open Medium at publication).

The earlier Replit-specific audit notes were removed with the Replit template
code (user storage, Drizzle schema, Passport) during the 2026-11-18 audit.
