// Dev-only Vite middleware. Loaded exclusively through
// `await import("./viteDev")` in the development branch of server/index.ts.
//
// Hard rule: NO static import of "vite", "@vitejs/*", "tailwindcss" or
// "../vite.config" anywhere in this module (not even inside a function).
// esbuild bundles server/index.ts without code splitting, so it inlines this
// module and hoists any static external import to the top of dist/index.js,
// which would make production crash under `npm ci --omit=dev`. Vite and the
// config file are therefore loaded at runtime, dynamically:
//   - `await import("vite")` stays a runtime dynamic import in the bundle;
//   - the config is read with vite's own loadConfigFromFile instead of a
//     static `import viteConfig from "../vite.config"`.
// tests/prod-bundle.test.ts fails the build if a static import sneaks back in.
import crypto from "node:crypto";
import fs from "fs";
import path from "path";
import type { Express } from "express";
import type { Server } from "http";

export async function setupVite(app: Express, server: Server) {
  const vite = await import("vite");
  const configPath = path.resolve(import.meta.dirname, "..", "vite.config.ts");
  const loaded = await vite.loadConfigFromFile(
    { command: "serve", mode: "development" },
    configPath,
  );
  if (!loaded) throw new Error(`Could not load the Vite config from ${configPath}`);
  const viteConfig = loaded.config;

  const viteLogger = vite.createLogger();
  const viteServer = await vite.createServer({
    ...viteConfig,
    configFile: false,
    customLogger: {
      ...viteLogger,
      error: (msg, options) => {
        viteLogger.error(msg, options);
        process.exit(1);
      },
    },
    server: {
      middlewareMode: true,
      hmr: { server },
    },
    appType: "custom",
  });

  app.use(viteServer.middlewares);
  app.use(async (req, res, next) => {
    const url = req.originalUrl;

    try {
      const clientTemplate = path.resolve(import.meta.dirname, "..", "client", "index.html");

      // always reload the index.html file from disk incase it changes
      let template = await fs.promises.readFile(clientTemplate, "utf-8");
      template = template.replace(
        `src="/src/main.tsx"`,
        `src="/src/main.tsx?v=${crypto.randomUUID()}"`,
      );
      const page = await viteServer.transformIndexHtml(url, template);
      res.status(200).set({ "Content-Type": "text/html" }).end(page);
    } catch (e) {
      viteServer.ssrFixStacktrace(e as Error);
      next(e);
    }
  });
}
