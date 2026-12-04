import express, { type Request, Response, NextFunction } from "express";
import compression from "compression";
import helmet from "helmet";
import { registerRoutes } from "./routes";
// static.ts has no vite reference, so it is safe to import statically:
// production runs with `npm ci --omit=dev` and only this module.
import { serveStatic, log } from "./static";
import logger from "./src/logger";

logger.info("✅ Winston logger initialized – startup check");

export function createApp() {
  const app = express();

  // Behind nginx. No cookies/sessions, so trust proxy is only for correct
  // client IPs in logs/errors.
  app.set("trust proxy", 1);
  app.disable("x-powered-by");

  // Compression (level 6 is a good balance on a Pi).
  app.use(compression({ level: 6, threshold: 1024 }));

  // Security headers. TT-09 dropped CORS and the no-op /api rate limiter: this
  // app has no API, so both were dead surface area.
  app.use(
    helmet({
      contentSecurityPolicy: process.env.NODE_ENV === "production" ? undefined : false,
      crossOriginEmbedderPolicy: false, // allow Vite HMR in dev
    }),
  );

  app.use(express.json({ limit: "1mb" }));
  app.use(express.urlencoded({ extended: false }));

  return app;
}

// TT-A-02 (audit 2026-12-04): the error body must not leak internal error
// messages (paths, stack hints) to clients. 4xx keep their message (they are
// client errors with safe text); 5xx get a generic body — full details stay
// in the winston log.
export function errorHandler(err: unknown, _req: Request, res: Response, _next: NextFunction) {
  const e = err as { status?: number; statusCode?: number; message?: string; stack?: string };
  const status = e.status || e.statusCode || 500;
  const message = status < 500 && e.message ? e.message : "Internal Server Error";
  logger.error("Unhandled request error", {
    status,
    message: e.message || "Internal Server Error",
    stack: e.stack,
  });
  if (res.headersSent) return;
  res.status(status).json({ message });
}

export async function buildServer() {
  const app = createApp();
  const server = await registerRoutes(app);

  // TT-09: there is no API. Any /api/* path gets a JSON 404 instead of falling
  // through to the SPA shell with a 200.
  // Express 5 wildcard syntax: matches /api/ and /api/<anything>, like
  // Express 4 "/api/*" did (bare /api still falls through to the SPA).
  app.all("/api/{*splat}", (_req, res) => {
    res.status(404).json({ error: "Not found" });
  });

  app.use(errorHandler);

  // Only set up Vite in development, and after the API 404 so the catch-all
  // SPA route does not shadow it. The dev module is imported dynamically and
  // reaches vite only via its own `await import("vite")`, so the bundled
  // dist/index.js keeps no static top-level import of a dev dependency
  // (tests/prod-bundle.test.ts pins that).
  if (app.get("env") === "development") {
    const { setupVite } = await import("./viteDev");
    await setupVite(app, server);
  } else {
    serveStatic(app);
  }

  return server;
}

// Start unless imported by the test runner, so tests can import
// buildServer/createApp. Do not compare import.meta.url with process.argv[1]:
// under pm2, argv[1] is pm2's ProcessContainerFork wrapper, so the server
// never listened in production (v1.1.0).
const isMain = !process.env.VITEST;
if (isMain) {
  buildServer()
    .then((server) => {
      const port = Number(process.env.PORT || 5000);
      const host = process.env.HOST || "127.0.0.1";
      server.listen({ port, host }, () => {
        log(`serving on ${host}:${port}`);
      });
    })
    .catch((error) => {
      logger.error("Failed to start server", {
        message: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      });
      process.exit(1);
    });
}
