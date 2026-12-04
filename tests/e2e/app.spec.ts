// Full E2E suite (v1.4.0, A5). Runs against the production build locally
// (127.0.0.1:5097) and, via `npm run test:e2e:live`, against the public site.
//
// LIVE SAFETY: every test in this file only ever issues GET requests to the
// server (page + static assets); all data lives in the test browser's
// localStorage and downloads are browser-side. Tests that exercise the v1.4.0
// UI (filters, summary, dedupe) are skipped on LIVE until the operator has
// deployed 1.4.0 — the live site then runs this same suite fully.
//
// No test in this suite may be skipped unconditionally: CI runs it as a
// required job and the suite must fail, not pass, if it ever stops running.
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { AxeBuilder } from "@axe-core/playwright";

const LIVE = process.env.TABLETAMER_BASE_URL !== undefined;
const ONLY_ON_140 = { reason: "live still runs v1.3.2 until v1.4.0 is deployed" };

const FIXTURES = path.resolve(import.meta.dirname, "fixtures");
const peopleCsv = {
  name: "people.csv",
  mimeType: "text/csv",
  buffer: readFileSync(path.join(FIXTURES, "people.csv")),
};
const dupesCsv = {
  name: "dupes.csv",
  mimeType: "text/csv",
  buffer: readFileSync(path.join(FIXTURES, "dupes.csv")),
};

async function loadFixture(page: Page, fixture: typeof peopleCsv) {
  await page.goto("/");
  await page.locator("#fileInput").setInputFiles(fixture);
  await page.waitForSelector("table tbody tr");
}

async function loadExample(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /try with example data/i }).click();
  await page.waitForSelector("table tbody tr");
}

function watchErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(err.message));
  return errors;
}

const IGNORED_ERRORS = [/static\.cloudflareinsights\.com/];
function appErrors(errors: string[]) {
  return errors.filter((e) => !IGNORED_ERRORS.some((re) => re.test(e)));
}

test.describe("load, search, sort", () => {
  test("fixture CSV loads and renders all rows", async ({ page }) => {
    const errors = watchErrors(page);
    await loadFixture(page, peopleCsv);
    const body = page.locator("table tbody");
    await expect(body.locator("tr")).toHaveCount(5);
    await expect(body).toContainText("Alice");
    await expect(page.locator("table thead")).toContainText("joined");
    expect(appErrors(errors)).toEqual([]);
  });

  test("search narrows rows across columns and Esc clears", async ({ page }) => {
    await loadFixture(page, peopleCsv);
    const search = page.getByPlaceholder("Search data...");
    await search.fill("paris");
    await expect(page.locator("table tbody tr")).toHaveCount(2);
    await expect(page.locator("table tbody")).toContainText("Bob");
    // Esc clears the search (keyboard shortcut) once the input is not focused.
    await search.blur();
    await page.keyboard.press("Escape");
    await expect(page.locator("table tbody tr")).toHaveCount(5);
  });

  test("sorting is type-aware for numbers and dates", async ({ page }) => {
    await loadFixture(page, peopleCsv);
    // age is an integer column: asc puts 25 first, desc puts 41 first.
    await page.locator('th:has-text("age")').click();
    await expect(page.locator("table tbody tr").first()).toContainText("25");
    await page.locator('th:has-text("age")').click();
    await expect(page.locator("table tbody tr").first()).toContainText("41");
    // joined is a date column: asc puts 2022-06-30 first.
    await page.locator('th:has-text("joined")').click();
    await expect(page.locator("table tbody tr").first()).toContainText("2022-06-30");
    // name sorts alphabetically.
    await page.locator('th:has-text("name")').click();
    await expect(page.locator("table tbody tr").first()).toContainText("Alice");
  });

  test("example data loads 150 rows and pages", async ({ page }) => {
    await loadExample(page);
    await expect(page.locator("table tbody tr")).toHaveCount(25); // default page size
    await expect(page.locator("body")).toContainText("150 of 150 rows");
    // Next page via the numbered pagination.
    await page.getByRole("button", { name: "2", exact: true }).click();
    await expect(page.locator("table tbody tr").first()).toContainText("26");
    // Rows-per-page select.
    await page.locator('[role="combobox"]').click();
    await page.getByRole("option", { name: "100" }).click();
    await expect(page.locator("table tbody tr")).toHaveCount(100);
  });
});

test.describe("edit and transforms", () => {
  test("cell edit via dialog persists the new value", async ({ page }) => {
    await loadFixture(page, peopleCsv);
    await page.locator("table tbody tr").first().locator("td").nth(1).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toBeVisible();
    const textarea = dialog.locator("textarea");
    await textarea.fill("Alicia");
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("table tbody tr").first()).toContainText("Alicia");
  });

  test("UPPERCASE transform applies to the edited cell", async ({ page }) => {
    await loadFixture(page, peopleCsv);
    await page.locator("table tbody tr").first().locator("td").nth(1).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("button", { name: "UPPERCASE" }).click();
    await dialog.getByRole("button", { name: "Save" }).click();
    await expect(page.locator("table tbody tr").first()).toContainText("ALICE");
  });
});

test.describe("columns", () => {
  test("hide and show a column via the Columns dialog", async ({ page }) => {
    await loadFixture(page, peopleCsv);
    await page.getByRole("button", { name: /Columns/ }).click();
    const dialog = page.getByRole("dialog");
    await dialog.locator('label:has-text("city")').click();
    await dialog.getByRole("button", { name: "Done" }).click();
    await expect(page.locator("table thead")).not.toContainText("city");
    await expect(page.locator("table tbody")).not.toContainText("Berlin");
    // Show it again.
    await page.getByRole("button", { name: /Columns/ }).click();
    await page.getByRole("dialog").locator('label:has-text("city")').click();
    await page.getByRole("dialog").getByRole("button", { name: "Done" }).click();
    await expect(page.locator("table thead")).toContainText("city");
  });

  test("Ctrl+M opens the column manager", async ({ page }) => {
    await loadFixture(page, peopleCsv);
    await page.keyboard.press("Control+m");
    await expect(page.getByRole("dialog")).toBeVisible();
    await expect(page.getByRole("dialog")).toContainText("Manage Columns");
  });
});

test.describe("export", () => {
  test("CSV export contains the edited data and escapes formulae", async ({ page }) => {
    await loadFixture(page, peopleCsv);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /Export/ }).click();
    await page.getByRole("menuitem", { name: "Export as CSV" }).click();
    const download = await downloadPromise;
    const content = readFileSync(await download.path(), "utf8");
    expect(content).toContain("name");
    expect(content).toContain("Alice");
    // The =1+1 cell must be prefixed so spreadsheets do not run it.
    expect(content).toContain("'=1+1");
    expect(content).not.toContain(",=1+1");
  });

  test("JSON export is valid JSON of the filtered view", async ({ page }) => {
    await loadFixture(page, peopleCsv);
    await page.getByPlaceholder("Search data...").fill("paris");
    // The search box commits debounced (150 ms); wait for the filter to apply.
    await expect(page.locator("table tbody tr")).toHaveCount(2);
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("button", { name: /Export/ }).click();
    await page.getByRole("menuitem", { name: "Export as JSON" }).click();
    const download = await downloadPromise;
    const parsed = JSON.parse(readFileSync(await download.path(), "utf8")) as unknown[];
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ name: "Bob", city: "Paris" });
  });
});

test.describe("persistence and upgrade", () => {
  test("the table survives a reload (localStorage)", async ({ page }) => {
    await loadFixture(page, peopleCsv);
    await page.reload();
    await page.waitForSelector("table tbody tr");
    await expect(page.locator("table tbody tr")).toHaveCount(5);
    await expect(page.locator("footer")).toContainText("people.csv");
  });

  test("a v1.3.2 stored shape (no storageVersion) loads intact in v1.4.0", async ({ page }) => {
    // Seed exactly what v1.3.2 wrote, before any app code runs.
    await page.addInitScript(() => {
      localStorage.setItem(
        "tableTamerData",
        JSON.stringify({
          data: [
            { id: "1", name: "Alice", age: "30" },
            { id: "2", name: "Bob", age: "25" },
          ],
          columns: ["id", "name", "age"],
          columnVisibility: { id: true, name: true, age: false },
          fileName: "legacy.csv",
          sortColumn: "name",
          sortDirection: "asc",
          pageSize: 10,
        }),
      );
    });
    await page.goto("/");
    await page.waitForSelector("table tbody tr");
    await expect(page.locator("table tbody tr")).toHaveCount(2);
    await expect(page.locator("table tbody")).toContainText("Alice");
    // The hidden column stays hidden, the sort is restored.
    await expect(page.locator("table thead")).not.toContainText("age");
    await expect(page.locator("footer")).toContainText("legacy.csv");
    // And the next save carries storageVersion 2 without dropping data
    // (on LIVE, which still runs v1.3.2 until v1.4.0 is deployed, the saved
    // shape simply has no storageVersion yet).
    const saved = await page.evaluate(() =>
      JSON.parse(localStorage.getItem("tableTamerData") ?? "{}"),
    );
    if (!LIVE) expect(saved.storageVersion).toBe(2);
    expect(saved.data).toHaveLength(2);
    expect(saved.sortColumn).toBe("name");
  });
});

test.describe("v1.4.0 features", () => {
  test("per-column range filter narrows rows and shows a badge", async ({ page }) => {
    test.skip(LIVE, ONLY_ON_140.reason);
    await loadFixture(page, peopleCsv);
    await page.locator('button[aria-label="Filter column age"]').click();
    const dialog = page.getByRole("dialog");
    await dialog.locator('[role="combobox"]').click();
    // Radix renders the options in a portal outside the dialog.
    await page.getByRole("option", { name: /between/ }).click();
    await dialog.getByLabel("Minimum for age").fill("29");
    await dialog.getByLabel("Maximum for age").fill("40");
    await dialog.getByRole("button", { name: "Apply" }).click();
    await expect(page.locator("table tbody tr")).toHaveCount(2); // Alice 30, Dave 35
    await expect(page.locator("table tbody")).toContainText("Alice");
    await expect(page.locator("table tbody")).toContainText("Dave");
    await expect(page.locator('button[aria-label^="Filters, "]')).toContainText("1");
    // Clear all via the Filters menu.
    await page.locator('button[aria-label^="Filters, "]').click();
    await page.getByRole("menuitem", { name: "Clear all filters" }).click();
    await expect(page.locator("table tbody tr")).toHaveCount(5);
  });

  test("empty filter finds blank cells", async ({ page }) => {
    test.skip(LIVE, ONLY_ON_140.reason);
    await loadFixture(page, peopleCsv);
    await page.locator('button[aria-label="Filter column note"]').click();
    const dialog = page.getByRole("dialog");
    await dialog.locator('[role="combobox"]').click();
    await page.getByRole("option", { name: "is empty" }).click();
    await dialog.getByRole("button", { name: "Apply" }).click();
    await expect(page.locator("table tbody tr")).toHaveCount(1); // Carol
    await expect(page.locator("table tbody")).toContainText("Carol");
  });

  test("column summary shows stats for numeric columns", async ({ page }) => {
    test.skip(LIVE, ONLY_ON_140.reason);
    await loadFixture(page, peopleCsv);
    await page.getByRole("button", { name: /Summary/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("Column summary");
    const ageRow = dialog.locator("tr", { hasText: "age" });
    await expect(ageRow).toContainText("integer");
    await expect(ageRow).toContainText("25"); // min
    await expect(ageRow).toContainText("41"); // max
    await expect(ageRow).toContainText("31.8"); // mean
    await dialog.getByRole("button", { name: "Close" }).first().click();
  });

  test("dedupe removes duplicate rows with a preview count", async ({ page }) => {
    test.skip(LIVE, ONLY_ON_140.reason);
    await loadFixture(page, dupesCsv);
    await expect(page.locator("table tbody tr")).toHaveCount(6);
    await page.getByRole("button", { name: /Dedupe/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("3 duplicate rows would be removed");
    await dialog.getByRole("button", { name: "Remove duplicates" }).click();
    await expect(page.locator("table tbody tr")).toHaveCount(3);
    await expect(page.locator("body")).toContainText("3 of 3 rows");
  });
});

test.describe("accessibility and mobile", () => {
  test("axe WCAG 2.1 AA on the empty state and the table, both themes", async ({ page }) => {
    test.skip(LIVE, ONLY_ON_140.reason); // live v1.3.2 has known axe findings fixed in 1.4.0
    await page.goto("/");
    let results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations, JSON.stringify(results.violations)).toEqual([]);

    await loadExample(page);
    results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations, JSON.stringify(results.violations)).toEqual([]);

    // Dark theme.
    await page.getByRole("button", { name: "Toggle theme" }).click();
    await expect(page.locator("html")).toHaveClass(/dark/);
    results = await new AxeBuilder({ page })
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
      .analyze();
    expect(results.violations, JSON.stringify(results.violations)).toEqual([]);
  });

  test("390 px: controls stay inside the viewport and are hit-testable", async ({ page }) => {
    test.skip(LIVE, ONLY_ON_140.reason); // the Filters/Summary/Dedupe buttons exist from v1.4.0
    await page.setViewportSize({ width: 390, height: 844 });
    await loadExample(page);
    // Dismiss toasts so they cannot cover the action bar in the hit-tests.
    for (const close of await page.getByRole("button", { name: "Close" }).all()) {
      await close.click().catch(() => {});
    }
    await page
      .locator("ol li")
      .first()
      .waitFor({ state: "detached", timeout: 5000 })
      .catch(() => {});

    const viewport = { width: 390, height: 844 };
    for (const name of ["Columns", "Filters", "Summary", "Dedupe", "Export", "New File"]) {
      const btn = page.getByRole("button", { name: new RegExp(name) }).first();
      const box = await btn.boundingBox();
      expect(box, `${name} has a box`).not.toBeNull();
      expect(box!.x >= 0 && box!.y >= 0, `${name} x/y in viewport`).toBe(true);
      expect(box!.x + box!.width <= viewport.width, `${name} right edge in viewport`).toBe(true);
      expect(box!.y + box!.height <= viewport.height, `${name} bottom edge in viewport`).toBe(true);
      // Hit-test: the element at the button's centre must be the button (or inside it).
      const cx = box!.x + box!.width / 2;
      const cy = box!.y + box!.height / 2;
      const hit = await page.evaluate(
        ([x, y]) => {
          const el = document.elementFromPoint(x, y);
          return el ? (el.closest("button")?.textContent?.trim() ?? "") : "";
        },
        [cx, cy],
      );
      expect(hit, `${name} is the hit target at its centre`).toContain(name);
    }

    // The filter dialog fits the viewport; its Apply button is reachable
    // (scrollable dialog content) and is the hit target after scrolling.
    await page.locator('button[aria-label^="Filter column "]').first().click();
    const dialog = page.getByRole("dialog");
    // Wait out the Radix enter animation (scale/translate) before measuring.
    await page.waitForFunction(() => {
      const el = document.querySelector('[role="dialog"]');
      if (!el) return false;
      const t = getComputedStyle(el).transform;
      return t === "none" || t === "matrix(1, 0, 0, 1, 0, 0)";
    });
    const dialogBox = await dialog.boundingBox();
    expect(dialogBox).not.toBeNull();
    expect(
      dialogBox!.x >= 0 &&
        dialogBox!.y >= 0 &&
        dialogBox!.x + dialogBox!.width <= viewport.width &&
        dialogBox!.y + dialogBox!.height <= viewport.height,
      "dialog inside the 390 px viewport",
    ).toBe(true);
    const apply = dialog.getByRole("button", { name: "Apply" });
    await apply.scrollIntoViewIfNeeded();
    const box = await apply.boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x >= 0 && box!.y + box!.height <= viewport.height, "Apply inside viewport").toBe(
      true,
    );
    const hit = await page.evaluate(
      ([x, y]) => {
        const el = document.elementFromPoint(x, y);
        return el ? (el.closest("button")?.textContent?.trim() ?? "") : "";
      },
      [box!.x + box!.width / 2, box!.y + box!.height / 2],
    );
    expect(hit, "Apply is the hit target").toBe("Apply");
    await apply.click();
    await expect(page.getByRole("dialog")).toBeHidden();
  });
});
