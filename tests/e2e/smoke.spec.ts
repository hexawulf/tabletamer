import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";

const { version } = JSON.parse(readFileSync("package.json", "utf-8")) as { version: string };

// `npm run test:e2e:live` runs the same suite against the public site, which
// sits behind nginx and Cloudflare. Those layers differ from the bare app in
// known ways, handled explicitly below.
const LIVE = process.env.TABLETAMER_BASE_URL !== undefined;

// Cloudflare Web Analytics injects its beacon at the edge; the app's CSP
// (script-src 'self') blocks it. That is CDN noise, not an app error.
const IGNORED_ERRORS = [/static\.cloudflareinsights\.com/];

// Collect console errors and uncaught exceptions for the whole page lifetime.
function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

function appErrors(errors: string[]): string[] {
  return errors.filter((e) => !IGNORED_ERRORS.some((re) => re.test(e)));
}

test("health check answers", async ({ request }) => {
  const res = await request.get("/healthz");
  if (LIVE) {
    // Public /healthz is answered by nginx itself with 204.
    expect([200, 204]).toContain(res.status());
    return;
  }
  expect(res.status()).toBe(200);
  expect(await res.json()).toEqual({ status: "ok", service: "tabletamer" });
});

test("app shell loads with security headers and no console errors", async ({ page }) => {
  const errors = watchErrors(page);
  const res = await page.goto("/");
  expect(res?.status()).toBe(200);

  const headers = res?.headers() ?? {};
  expect(headers["content-security-policy"]).toContain("default-src 'self'");
  expect(headers["content-security-policy"]).toContain("script-src 'self'");
  expect(headers["x-content-type-options"]).toContain("nosniff");
  expect(headers["x-powered-by"]).toBeUndefined();
  expect(headers["cache-control"]).toBe("no-cache");

  await expect(page).toHaveTitle("TableTamer");
  await expect(page.getByRole("heading", { name: "Welcome to TableTamer" })).toBeVisible();
  // Footer version comes from package.json at build time (__APP_VERSION__).
  // Locally the build must match package.json exactly; on LIVE the deployed
  // release can lag the checkout until the operator deploys, so only require
  // a well-formed version there.
  if (LIVE) {
    await expect(page.locator("footer")).toContainText(/TableTamer v\d+\.\d+\.\d+/);
  } else {
    await expect(page.locator("footer")).toContainText(`TableTamer v${version}`);
  }
  // Header icons render (the GitHub mark is a local icon since lucide-react 1.x).
  await expect(page.getByRole("button", { name: "View on GitHub" }).locator("svg")).toBeVisible();
  await expect(page.getByRole("button", { name: "Toggle theme" }).locator("svg")).toHaveCount(2);
  expect(appErrors(errors)).toEqual([]);
});

test("security headers are sent once", async ({ request }) => {
  // TT-11 regression guard: nginx must not repeat headers helmet already
  // sends (fixed 2026-11-20 by removing the vhost's add_header lines).
  const res = await request.get("/");
  const names = res.headersArray().map((h) => h.name.toLowerCase());
  for (const name of ["x-content-type-options", "x-frame-options", "x-xss-protection"]) {
    expect(
      names.filter((n) => n === name),
      name,
    ).toHaveLength(1);
  }
});

test("example data renders a searchable table", async ({ page }) => {
  const errors = watchErrors(page);
  await page.goto("/");
  await page.getByRole("button", { name: /try with example data/i }).click();

  const table = page.locator("table");
  await expect(table).toBeVisible();
  await expect(table.locator("thead")).toContainText("first_name");
  await expect(table.locator("tbody tr").first()).toBeVisible();

  await page.getByPlaceholder("Search data...").fill("example42@example.com");
  await expect(table.locator("tbody tr")).toHaveCount(1);
  await expect(table.locator("tbody")).toContainText("example42@example.com");
  expect(appErrors(errors)).toEqual([]);
});

test("uploaded CSV keeps raw values (no coercion)", async ({ page }) => {
  await page.goto("/");
  await page.locator("#fileInput").setInputFiles({
    name: "smoke.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("zip,code,flag\n00123,1e3,TRUE\n04567,12345678901234567890,FALSE\n"),
  });

  const body = page.locator("table tbody");
  await expect(body.locator("tr")).toHaveCount(2);
  await expect(body).toContainText("00123");
  await expect(body).toContainText("1e3");
  await expect(body).toContainText("12345678901234567890");
});

test("robots.txt and sitemap.xml are served as static crawl files", async ({ request }) => {
  const robots = await request.get("/robots.txt");
  expect(robots.status()).toBe(200);
  expect(robots.headers()["content-type"]).toMatch(/text\/plain/);
  const robotsBody = await robots.text();
  expect(robotsBody).toContain("User-agent: *");
  expect(robotsBody).toContain("Allow: /");
  expect(robotsBody).toContain("Sitemap: https://tabletamer.piapps.dev/sitemap.xml");
  expect(robotsBody).not.toMatch(/<html/i);

  const sitemap = await request.get("/sitemap.xml");
  expect(sitemap.status()).toBe(200);
  expect(sitemap.headers()["content-type"]).toMatch(/xml/);
  const sitemapBody = await sitemap.text();
  expect(sitemapBody).toContain('<?xml version="1.0" encoding="UTF-8"?>');
  expect(sitemapBody).toContain("<loc>https://tabletamer.piapps.dev/</loc>");
  expect(sitemapBody).not.toMatch(/<html/i);
});

test("homepage has a canonical URL and a description", async ({ page }) => {
  await page.goto("/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://tabletamer.piapps.dev/",
  );
  await expect(page.locator('meta[name="description"]')).toHaveAttribute(
    "content",
    "Turn a CSV file into a table you can search, sort, edit, and export, all in your browser.",
  );
});

test("unknown API and asset paths 404 instead of the SPA shell", async ({ request }) => {
  for (const path of ["/api/", "/api/nope", "/api/a/b"]) {
    const api = await request.get(path);
    expect(api.status(), path).toBe(404);
    expect(await api.json()).toEqual({ error: "Not found" });
  }

  const asset = await request.get("/assets/does-not-exist.js");
  expect(asset.status()).toBe(404);
});

test("teal SVG favicon loads and About modal closes cleanly", async ({ page, request }) => {
  const icon = await request.get("/favicon.svg");
  expect(icon.status()).toBe(200);
  expect(icon.headers()["content-type"]).toContain("image/svg+xml");

  const errors = watchErrors(page);
  await page.goto("/");
  await page.getByRole("button", { name: /about/i }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  if (LIVE) {
    await expect(dialog).toContainText(/TableTamer v\d+\.\d+\.\d+/);
  } else {
    await expect(dialog).toContainText(`TableTamer v${version}`);
  }
  // Regression guard: Close button must stay inside viewport and be clickable.
  await dialog.getByRole("button", { name: "Close" }).first().click();
  await expect(dialog).toBeHidden();
  expect(appErrors(errors)).toEqual([]);
});
