// @vitest-environment node
/**
 * Contract test for the lean production install (v1.5.0, item 1).
 *
 * The server is bundled with `esbuild server/index.ts --packages=external
 * --bundle --format=esm` WITHOUT code splitting, so a dynamically imported
 * local module is inlined and any STATIC import of a package inside it is
 * hoisted to the top of dist/index.js. Production must run with
 * `npm ci --omit=dev`, so the bundle must not statically import vite,
 * @vitejs/*, tailwindcss or @tailwindcss/* — a dynamic `import("vite")`
 * inside the development-only branch is fine and expected.
 *
 * This test re-runs the exact bundle command to a temp file (CI runs
 * `npm test` before `npm run build`, so dist/index.js may not exist yet)
 * and asserts on the produced bundle.
 */
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { buildSync } from "esbuild";
import { afterAll, describe, expect, it } from "vitest";

const repoRoot = path.resolve(import.meta.dirname, "..");

// Static ESM import/export ... from "<pkg>" or side-effect import "<pkg>".
const STATIC_IMPORT =
  /^(?:import|export)\s[^;]*?from\s*["'](?:vite|@vitejs\/[^"']*|tailwindcss|@tailwindcss\/[^"']*)["'];?\s*$/m;
const SIDE_EFFECT_IMPORT =
  /^import\s*["'](?:vite|@vitejs\/[^"']*|tailwindcss|@tailwindcss\/[^"']*)["'];?\s*$/m;
// Runtime dynamic import of vite (allowed, development branch only).
const DYNAMIC_VITE = /import\(\s*["']vite["']\s*\)/;

let tmp: string;
let bundle: string;

afterAll(() => {
  if (tmp) rmSync(tmp, { recursive: true, force: true });
});

describe("production server bundle (dist/index.js)", () => {
  it("bundles with the same esbuild flags as npm run build", () => {
    tmp = mkdtempSync(path.join(tmpdir(), "tabletamer-prod-bundle-"));
    const outfile = path.join(tmp, "index.js");
    buildSync({
      entryPoints: [path.join(repoRoot, "server", "index.ts")],
      platform: "node",
      packages: "external",
      bundle: true,
      format: "esm",
      outfile,
    });
    bundle = readFileSync(outfile, "utf8");
    expect(bundle.length).toBeGreaterThan(0);
  });

  it("has no static top-level import of a dev-only build package", () => {
    expect(bundle).not.toMatch(STATIC_IMPORT);
    expect(bundle).not.toMatch(SIDE_EFFECT_IMPORT);
    // Belt and braces: no require() of them either.
    expect(bundle).not.toMatch(
      /require\(\s*["'](?:vite|@vitejs\/[^"']*|tailwindcss|@tailwindcss\/[^"']*)["']\s*\)/,
    );
  });

  it("still loads vite dynamically in the development branch", () => {
    expect(bundle).toMatch(DYNAMIC_VITE);
  });

  it("keeps the production-only modules statically imported (express, helmet, static serving)", () => {
    expect(bundle).toMatch(/from\s*["']express["']/);
    expect(bundle).toMatch(/from\s*["']helmet["']/);
  });
});
