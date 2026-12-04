// Money (currency) columns, v1.5.0 (item 2): the example data's amount column
// and a fixture with negatives, accounting negatives and thousands separators
// are typed "currency"; sort is numeric, the summary shows $-formatted
// min/max/mean/median, and the number-range filter works on money.
//
// LIVE: like the rest of the suite these run against the public site too; the
// new 1.5.0 assertions are expected to fail live until 1.5.0 is deployed (no
// skips are allowed anywhere in this suite).
import { readFileSync } from "node:fs";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";

const FIXTURES = path.resolve(import.meta.dirname, "fixtures");
const moneyCsv = {
  name: "money.csv",
  mimeType: "text/csv",
  buffer: readFileSync(path.join(FIXTURES, "money.csv")),
};

async function loadMoney(page: Page) {
  await page.goto("/");
  await page.locator("#fileInput").setInputFiles(moneyCsv);
  await page.waitForSelector("table tbody tr");
}

async function loadExample(page: Page) {
  await page.goto("/");
  await page.getByRole("button", { name: /try with example data/i }).click();
  await page.waitForSelector("table tbody tr");
}

const priceCells = (page: Page) => page.locator("table tbody tr td:nth-child(3)").allTextContents();

test("money column sorts numerically (negatives, accounting negatives, thousands)", async ({
  page,
}) => {
  await loadMoney(page);
  await page.locator('th:has-text("price")').click(); // asc
  await expect
    .poll(async () => (await priceCells(page)).join("|"))
    .toBe("-$5.00|($5.00)|$0.99|$250.00|$718.61|$1,200.00");
  await page.locator('th:has-text("price")').click(); // desc
  await expect
    .poll(async () => (await priceCells(page)).join("|"))
    .toBe("$1,200.00|$718.61|$250.00|$0.99|-$5.00|($5.00)");
});

test("range filter works on a money column", async ({ page }) => {
  await loadMoney(page);
  await page.locator('button[aria-label="Filter column price"]').click();
  const dialog = page.getByRole("dialog");
  await dialog.locator('[role="combobox"]').click();
  await page.getByRole("option", { name: /between/ }).click();
  await dialog.getByLabel("Minimum for price").fill("100");
  await dialog.getByLabel("Maximum for price").fill("$1,000.00");
  await dialog.getByRole("button", { name: "Apply" }).click();
  await expect(page.locator("table tbody tr")).toHaveCount(2); // $718.61, $250.00
  await expect(page.locator("table tbody")).toContainText("Alpha");
  await expect(page.locator("table tbody")).toContainText("Zeta");
  await expect(page.locator("table tbody")).not.toContainText("Beta");
});

test("column summary shows currency type and $-formatted stats", async ({ page }) => {
  await loadMoney(page);
  await page.getByRole("button", { name: /Summary/ }).click();
  const dialog = page.getByRole("dialog");
  await expect(dialog).toContainText("Column summary");
  const priceRow = dialog.locator("tr", { hasText: "price" });
  await expect(priceRow).toContainText("currency");
  await expect(priceRow).toContainText("-$5.00"); // min
  await expect(priceRow).toContainText("$1,200.00"); // max
  await dialog.getByRole("button", { name: "Close" }).first().click();
});

test("example data: the amount column summary shows money numbers", async ({ page }) => {
  await loadExample(page);
  await page.getByRole("button", { name: /Summary/ }).click();
  const dialog = page.getByRole("dialog");
  const amountRow = dialog.locator("tr", { hasText: "amount" });
  await expect(amountRow).toContainText("currency");
  // min/max/mean/median are $-formatted, not em-dashes.
  const rowText = await amountRow.textContent();
  expect(rowText).toMatch(/\$-?\d/); // at least one $-formatted stat
  expect(rowText).not.toContain("—"); // no "no stats" dashes in the amount row
  await dialog.getByRole("button", { name: "Close" }).first().click();
});

test("a stored 1.4.0 table (storageVersion 2) loads intact and money is detected", async ({
  page,
}) => {
  // The 1.4.0 stored shape: storageVersion 2, data/columns/columnVisibility/
  // columnFilters/... — notably NO columnTypes (types are re-detected on
  // restore), so 1.5.0 needs no migration and drops no data.
  const stored = {
    storageVersion: 2,
    data: [
      { id: "1", price: "$718.61" },
      { id: "2", price: "$1,200.00" },
      { id: "3", price: "-$5.00" },
    ],
    columns: ["id", "price"],
    columnVisibility: { id: true, price: true },
    columnFilters: {},
    fileName: "money.csv",
    sortColumn: null,
    sortDirection: "asc",
    pageSize: 25,
  };
  await page.addInitScript((value) => {
    localStorage.setItem("tableTamerData", JSON.stringify(value));
  }, stored);
  await page.goto("/");
  await page.waitForSelector("table tbody tr");
  await expect(page.locator("table tbody tr")).toHaveCount(3);
  await expect(page.locator("table tbody")).toContainText("$1,200.00");
  await expect(page.locator("table tbody")).toContainText("-$5.00");
  // The restored column is detected as currency in 1.5.0.
  await page.getByRole("button", { name: /Summary/ }).click();
  const dialog = page.getByRole("dialog");
  const priceRow = dialog.locator("tr", { hasText: "price" });
  await expect(priceRow).toContainText("currency");
  await expect(priceRow).toContainText("-$5.00");
  await dialog.getByRole("button", { name: "Close" }).first().click();
});
