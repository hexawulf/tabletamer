// 1440 px column-summary dialog (audit 2026-12-05): the "Top values" column
// was squeezed to about one character wide, so its text stacked vertically
// and rows grew very tall. Geometry assertions, light and dark theme.
import { expect, test, type Page } from "@playwright/test";

async function openSummaryAt1440(page: Page, dark: boolean) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  if (dark) {
    await page.getByRole("button", { name: "Toggle theme" }).first().click();
    await expect(page.locator("html")).toHaveClass(/dark/);
  }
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

for (const dark of [false, true]) {
  test(`1440 px summary table is readable (${dark ? "dark" : "light"})`, async ({ page }) => {
    const dialog = await openSummaryAt1440(page, dark);
    const geom = await dialog.evaluate((d) => {
      const table = d.querySelector("table") as HTMLTableElement;
      const wrap = table.parentElement as HTMLElement;
      const rows = Array.from(table.querySelectorAll("tbody tr")) as HTMLElement[];
      const topCells = rows.map((r) => r.lastElementChild as HTMLElement);
      return {
        wrapScroll: wrap.scrollWidth - wrap.clientWidth,
        minTopWidth: Math.min(...topCells.map((c) => c.getBoundingClientRect().width)),
        maxRowHeight: Math.max(...rows.map((r) => r.getBoundingClientRect().height)),
      };
    });
    expect(geom.wrapScroll, "no sideways scroll at 1440 px").toBeLessThanOrEqual(0);
    expect(geom.minTopWidth, "Top values column is at least 160 px wide").toBeGreaterThanOrEqual(
      160,
    );
    // Five top values, one per line, is the tallest a row may be.
    expect(geom.maxRowHeight, "no row taller than five lines").toBeLessThanOrEqual(120);
  });
}
