// Production server module: static file serving and the log helper.
//
// This module must stay free of any import of vite / @vitejs/* / tailwindcss
// (not even inside a function body as a static import): server/index.ts is
// bundled with `esbuild --packages=external` WITHOUT code splitting, so a
// dynamically imported local module gets inlined and its static external
// imports are hoisted to the top of dist/index.js. A top-level
// `import ... from "vite"` there would crash production under
// `npm ci --omit=dev`. The dev-only Vite middleware lives in viteDev.ts and
// reaches vite exclusively through `await import("vite")`, which esbuild
// leaves as a runtime dynamic import. tests/prod-bundle.test.ts pins this.
import express, { type Express } from "express";
import fs from "fs";
import path from "path";

import logger from "./src/logger";

export function log(message: string, source = "express") {
  // The Winston logger already includes a timestamp and service name.
  logger.info(`[${source}] ${message}`);
}

export function serveStatic(app: Express) {
  const distPath = path.resolve(import.meta.dirname, "public");

  if (!fs.existsSync(distPath)) {
    throw new Error(
      `Could not find the build directory: ${distPath}, make sure to build the client first`,
    );
  }

  // TT-09: hashed assets under /assets/ are immutable and cached for a year;
  // the HTML shell is no-cache so a deploy is picked up.
  app.use(
    express.static(distPath, {
      setHeaders: (res, filePath) => {
        const rel = path.relative(distPath, filePath);
        if (rel.startsWith("assets" + path.sep)) {
          res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
        } else {
          res.setHeader("Cache-Control", "no-cache");
        }
      },
    }),
  );

  // A missing file under /assets/ must 404, not fall through to the SPA shell.
  app.get("/assets/{*splat}", (_req, res) => {
    res.status(404).type("text/plain").send("Not found");
  });

  // SPA fallback for everything else (no-cache HTML).
  app.use((_req, res) => {
    res.setHeader("Cache-Control", "no-cache");
    res.sendFile(path.resolve(distPath, "index.html"));
  });
}
