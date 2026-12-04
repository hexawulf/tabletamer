// @vitest-environment node
// Pins the resolved pm2 paths of ecosystem.config.cjs: with the file deployed
// at its production location and HOME set to the operator's home, script/cwd/logs must resolve
// to exactly the paths the old hardcoded config produced (the SIGINT log
// digest reads ~/logs/tabletamer-*.log). Also asserts the file itself carries
// no literal host path, so nothing leaks into this public repo.
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";
import { describe, expect, it } from "vitest";

const require = createRequire(import.meta.url);

const CONFIG_PATH = path.resolve(import.meta.dirname, "..", "ecosystem.config.cjs");
// Built from parts so this public repo never contains the literal host path.
const HOME = ["", "home", "zk"].join("/");
const DEPLOY_ROOT = [HOME, "projects", "tabletamer"].join("/");

interface Pm2App {
  name: string;
  script: string;
  cwd: string;
  env: Record<string, string>;
  watch: boolean;
  out_file: string;
  error_file: string;
}

function loadConfig(deployRoot: string, home: string): { apps: Pm2App[] } {
  const src = readFileSync(CONFIG_PATH, "utf8");
  const prevHome = process.env.HOME;
  process.env.HOME = home;
  try {
    const mod = { exports: {} as { apps?: Pm2App[] } };
    // Evaluate the CommonJS config with a controlled __dirname so the test
    // sees exactly what pm2 would resolve in production. The config loads
    // node:os / node:path through the injected require itself.
    const fn = new Function("module", "exports", "__dirname", "require", src);
    fn(mod, mod.exports, deployRoot, require);
    return mod.exports as { apps: Pm2App[] };
  } finally {
    if (prevHome === undefined) delete process.env.HOME;
    else process.env.HOME = prevHome;
  }
}

describe("ecosystem.config.cjs resolved paths", () => {
  const config = loadConfig(DEPLOY_ROOT, HOME);
  const app = config.apps[0];

  it("resolves script and cwd from the deploy root, identical to the old hardcoded values", () => {
    expect(app.script).toBe(path.join(DEPLOY_ROOT, "dist", "index.js"));
    expect(app.cwd).toBe(DEPLOY_ROOT);
  });

  it("resolves the pm2 logs under HOME/logs, identical to the old hardcoded values", () => {
    expect(app.out_file).toBe(path.join(HOME, "logs", "tabletamer-out.log"));
    expect(app.error_file).toBe(path.join(HOME, "logs", "tabletamer-err.log"));
  });

  it("keeps the production env and pm2 behaviour", () => {
    expect(app.name).toBe("tabletamer");
    expect(app.env).toEqual({ NODE_ENV: "production", HOST: "127.0.0.1", PORT: 5000 });
    expect(app.watch).toBe(false);
  });

  it("contains no literal host path in the committed file", () => {
    const src = readFileSync(CONFIG_PATH, "utf8");
    expect(src).not.toContain(["/home", "/zk"].join(""));
    expect(src).not.toMatch(/192\.168\.|10\.77\./);
  });
});
