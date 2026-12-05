// 390 px column-summary dialog (v1.5.0, item 5): no horizontal page or dialog
// scroll; long values wrap. Geometry assertions, both themes.
import { expect, test } from "@playwright/test";

async function openSummaryAt390(page: import("@playwright/test").Page) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: /try with example data/i }).click();
  await page.waitForSelector("table tbody tr");
  await page.getByRole("button", { name: /Summary/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  // Wait out the Radix enter animation before measuring geometry.
  await page.waitForFunction(() => {
    const el = document.querySelector('[role="dialog"]');
    if (!el) return false;
    const t = getComputedStyle(el).transform;
    return t === "none" || t === "matrix(1, 0, 0, 1, 0, 0)";
  });
  return dialog;
}

test.describe("390 px column summary dialog", () => {
  test("light theme: no horizontal page or dialog scroll", async ({ page }) => {
    const dialog = await openSummaryAt390(page);
    const box = await dialog.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x >= 0 && box!.y >= 0, "dialog origin inside viewport").toBe(true);
    expect(box!.x + box!.width <= 390, "dialog right edge inside 390 px").toBe(true);
    const geom = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"]') as HTMLElement;
      return {
        dialogScroll: d.scrollWidth - d.clientWidth,
        pageScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        bodyScroll: document.body.scrollWidth - document.body.clientWidth,
      };
    });
    expect(geom.dialogScroll, "dialog scrollWidth <= clientWidth").toBeLessThanOrEqual(0);
    expect(geom.pageScroll, "page scrollWidth <= clientWidth").toBeLessThanOrEqual(0);
    expect(geom.bodyScroll, "body scrollWidth <= clientWidth").toBeLessThanOrEqual(0);
    // The card list (not the wide table) is what renders at 390 px.
    await expect(dialog.locator(".sm\\:hidden > div").first()).toBeVisible();
  });

  test("dark theme: no horizontal page or dialog scroll", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/");
    // Toggle before opening the dialog: the modal overlay covers the header.
    await page.getByRole("button", { name: "Toggle theme" }).first().click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    await page.getByRole("button", { name: /try with example data/i }).click();
    await page.waitForSelector("table tbody tr");
    await page.getByRole("button", { name: /Summary/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    await page.waitForFunction(() => {
      const el = document.querySelector('[role="dialog"]');
      if (!el) return false;
      const t = getComputedStyle(el).transform;
      return t === "none" || t === "matrix(1, 0, 0, 1, 0, 0)";
    });
    const box = await dialog.boundingBox();
    expect(box!.x >= 0 && box!.x + box!.width <= 390, "dialog inside 390 px in dark").toBe(true);
    const geom = await page.evaluate(() => {
      const d = document.querySelector('[role="dialog"]') as HTMLElement;
      return {
        dialogScroll: d.scrollWidth - d.clientWidth,
        pageScroll: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      };
    });
    expect(geom.dialogScroll).toBeLessThanOrEqual(0);
    expect(geom.pageScroll).toBeLessThanOrEqual(0);
  });
});
