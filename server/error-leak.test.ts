// @vitest-environment node
// TT-A-02 regression test: a 5xx must not leak the internal error message
// (paths, stack hints) to the client; the winston log keeps the details.
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp, errorHandler } from "./index";

function appWithBoom() {
  const app = createApp();
  app.get("/boom", () => {
    throw new Error("secret detail: /srv/internal/tabletamer/config");
  });
  app.get("/bad-request", (_req, res, next) => {
    const err = new Error("that field is required") as Error & { status: number };
    err.status = 400;
    next(err);
  });
  app.use(errorHandler);
  return app;
}

describe("TT-A-02: error responses do not leak internals", () => {
  it("a 500 returns a generic message, not the thrown error's message", async () => {
    const res = await request(appWithBoom()).get("/boom");
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ message: "Internal Server Error" });
    expect(JSON.stringify(res.body)).not.toContain("secret detail");
    expect(JSON.stringify(res.body)).not.toContain("/srv/internal");
  });

  it("a 4xx keeps its (safe) client-facing message", async () => {
    const res = await request(appWithBoom()).get("/bad-request");
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ message: "that field is required" });
  });
});
