// Money (currency) columns, v1.5.0: one parser (parseMoneyValue) drives
// detection, sort, summary and the number-range filter.
import { describe, expect, it } from "vitest";
import {
  detectColumnType,
  parseMoneyValue,
  moneyCurrencyOf,
  sortRowsByType,
  formatMoneyValue,
} from "./columnTypes";
import { computeColumnStats } from "./columnStats";
import { matchesColumnFilter, type ColumnFilter } from "./columnFilters";

const col = (values: string[]) => values.map((v) => ({ c: v }));

// ---------- accept / reject table (>= 25 cases) ----------
const ACCEPT: [string, number][] = [
  ["$718.61", 718.61],
  ["$0.99", 0.99],
  ["$1,200.00", 1200],
  ["$1,234,567.89", 1234567.89],
  ["-$5.00", -5],
  ["+$5.00", 5],
  ["($5.00)", -5],
  ["(5.00)", -5],
  ["-$1,200.00", -1200],
  ["€3.50", 3.5],
  ["£9.99", 9.99],
  ["¥1000", 1000],
  ["5.00€", 5],
  ["12.50 $", 12.5],
  ["USD 12.50", 12.5],
  ["$ 42", 42],
  ["$42", 42],
  ["$-5.00", -5],
  ["€-3.50", -3.5],
  ["( $5.00 )", -5],
  ["$0", 0],
  ["USD 1,000.00", 1000],
];

const REJECT = [
  "$abc",
  "1.2.3",
  "$",
  "€",
  "USD", // code without a number
  "USD12.50", // code must be separated by whitespace
  "phone: 555-123-4567",
  "203.0.113.5", // IP
  "1.234,56", // ambiguous European format — stays string, never misparsed
  "1,234", // thousands without a currency marker
  "12,34",
  "10.5.2",
  "$-",
  "$$5",
  "$5$",
  "12 USD", // trailing ISO code not supported
  "",
  "   ",
  "abc $5",
  "5x",
  "NaN",
  "Infinity",
  "-$",
  "(abc)",
  "(5.00", // unbalanced paren
];

describe("parseMoneyValue accept cases", () => {
  for (const [input, expected] of ACCEPT) {
    it(`accepts ${JSON.stringify(input)} -> ${expected}`, () => {
      expect(parseMoneyValue(input)).toBeCloseTo(expected, 10);
    });
  }
});

describe("parseMoneyValue reject cases", () => {
  for (const input of REJECT) {
    it(`rejects ${JSON.stringify(input)}`, () => {
      expect(parseMoneyValue(input)).toBeNull();
    });
  }
});

describe("currency detection", () => {
  it("detects a currency column", () => {
    expect(detectColumnType(["$718.61", "$1,200.00", "-$5.00", "($5.00)"])).toBe("currency");
    expect(detectColumnType(["€3.50", "€9.99"])).toBe("currency");
    expect(detectColumnType(["USD 12.50", "USD 1,000.00"])).toBe("currency");
    expect(detectColumnType(["5.00€", "9.99€"])).toBe("currency");
  });

  it("rejects mixed currencies in one column (stays string)", () => {
    expect(detectColumnType(["$718.61", "€3.50"])).toBe("string");
    expect(detectColumnType(["$5", "USD 5"])).toBe("string");
  });

  it("rejects money-looking junk", () => {
    expect(detectColumnType(["$abc", "$5"])).toBe("string");
    expect(detectColumnType(["203.0.113.5", "203.0.113.6"])).toBe("string");
    expect(detectColumnType(["555-123-4567", "555-123-4568"])).toBe("string");
    expect(detectColumnType(["1.234,56", "2.345,67"])).toBe("string");
  });

  it("plain numbers never become currency", () => {
    expect(detectColumnType(["1", "2", "3"])).toBe("integer");
    expect(detectColumnType(["1.5", "2.5"])).toBe("decimal");
    expect(detectColumnType(["1,200", "1,300"])).toBe("string"); // no currency marker
  });

  it("existing types are unchanged (characterization)", () => {
    expect(detectColumnType(["2026-01-02", "2024-12-31"])).toBe("date");
    expect(detectColumnType(["TRUE", "false", "Yes"])).toBe("boolean");
    expect(detectColumnType(["apple", "banana"])).toBe("string");
    expect(detectColumnType(["1", "two"])).toBe("string");
    expect(detectColumnType([])).toBe("unknown");
    expect(detectColumnType(["", "  "])).toBe("unknown");
    expect(detectColumnType(["$5", ""])).toBe("currency"); // blanks ignored
  });

  it("moneyCurrencyOf reports the marker", () => {
    expect(moneyCurrencyOf("$5.00")).toBe("$");
    expect(moneyCurrencyOf("USD 5.00")).toBe("USD");
    expect(moneyCurrencyOf("(5.00)")).toBe("");
    expect(moneyCurrencyOf("abc")).toBeNull();
  });
});

describe("currency detection: no false positives (audit 2026-12-05)", () => {
  it("label + number columns are not money", () => {
    expect(detectColumnType(["Day 1", "Day 2", "Day 3"])).toBe("string");
    expect(detectColumnType(["Row 10", "Row 11"])).toBe("string");
    expect(detectColumnType(["abc 5", "abc 6"])).toBe("string");
    expect(detectColumnType(["cup 3", "top 5"])).toBe("string");
    expect(parseMoneyValue("eur 7.25")).toBeNull(); // ISO codes are upper case only
    expect(parseMoneyValue("XYZ 5")).toBeNull(); // not an ISO 4217 code
  });

  it("footnote markers and plain negatives are not money", () => {
    expect(detectColumnType(["(1)", "(2)", "(3)"])).toBe("string");
    expect(parseMoneyValue("-5")).toBeNull();
    expect(parseMoneyValue("(5)")).toBeNull();
    expect(detectColumnType(["-5", "(3.00)"])).toBe("string");
  });

  it("a bare accounting negative joins a single-currency column", () => {
    expect(detectColumnType(["$718.61", "$1,200.00", "-$5.00", "(5.00)"])).toBe("currency");
    const stats = computeColumnStats(col(["(5.00)", "$10.00"]), "c", "currency");
    expect(stats.min).toBe("-$5.00");
    expect(stats.max).toBe("$10.00");
    expect(detectColumnType(["$5.00", "€5.00", "(5.00)"])).toBe("string");
  });
});

describe("currency sort", () => {
  it("sorts numerically including negatives and thousands", () => {
    const rows = col(["$718.61", "$1,200.00", "-$5.00", "($5.00)", "$0.99"]);
    const asc = sortRowsByType(rows, "c", "asc", "currency").map((r) => r.c);
    expect(asc).toEqual(["-$5.00", "($5.00)", "$0.99", "$718.61", "$1,200.00"]);
    const desc = sortRowsByType(rows, "c", "desc", "currency").map((r) => r.c);
    expect(desc).toEqual(["$1,200.00", "$718.61", "$0.99", "-$5.00", "($5.00)"]);
  });

  it("keeps blanks last in both directions", () => {
    const rows = col(["$10.00", "", "$2.00"]);
    const asc = sortRowsByType(rows, "c", "asc", "currency").map((r) => r.c);
    const desc = sortRowsByType(rows, "c", "desc", "currency").map((r) => r.c);
    expect(asc[2]).toBe("");
    expect(desc[2]).toBe("");
  });
});

describe("currency summary", () => {
  it("shows min/max/mean/median formatted with the column symbol and 2 decimals", () => {
    const rows = col(["$1,200.00", "$718.61", "-$5.00", "$0.99"]);
    const stats = computeColumnStats(rows, "c", "currency");
    expect(stats.min).toBe("-$5.00");
    expect(stats.max).toBe("$1,200.00");
    // mean of (-5 + 718.61 + 0.99 + 1200) / 4 = 478.65
    expect(stats.mean).toBe("$478.65");
    // median of sorted [-5, 0.99, 718.61, 1200] = (0.99 + 718.61) / 2 = 359.80
    expect(stats.median).toBe("$359.80");
    expect(stats.type).toBe("currency");
    expect(stats.count).toBe(4);
  });

  it("formats a trailing symbol after the number", () => {
    const rows = col(["5.00€", "9.99€"]);
    const stats = computeColumnStats(rows, "c", "currency");
    expect(stats.min).toBe("5.00€");
    expect(stats.max).toBe("9.99€");
  });

  it("formatMoneyValue uses 2 decimals and thousands separators", () => {
    expect(formatMoneyValue(1234567.891, "$")).toBe("$1,234,567.89");
    expect(formatMoneyValue(-5, "€")).toBe("-€5.00");
    expect(formatMoneyValue(5, "€", true)).toBe("5.00€");
    expect(formatMoneyValue(5, "")).toBe("5.00");
  });
});

describe("currency range filter", () => {
  const f = (from: string, to: string): ColumnFilter => ({ op: "range", from, to });

  it("accepts money-string and plain-number bounds", () => {
    expect(matchesColumnFilter("$500.00", "currency", f("$100", "$1,000"))).toBe(true);
    expect(matchesColumnFilter("$500.00", "currency", f("100", "1000"))).toBe(true);
    expect(matchesColumnFilter("$50.00", "currency", f("100", "1000"))).toBe(false);
    expect(matchesColumnFilter("$5,000.00", "currency", f("$100", ""))).toBe(true);
    expect(matchesColumnFilter("$50.00", "currency", f("", "$100"))).toBe(true);
    expect(matchesColumnFilter("-$5.00", "currency", f("-10", "0"))).toBe(true);
    expect(matchesColumnFilter("($5.00)", "currency", f("-10", "0"))).toBe(true);
  });

  it("blanks never match a range", () => {
    expect(matchesColumnFilter("", "currency", f("0", "100"))).toBe(false);
  });

  it("non-money cells in a currency column fall back to string compare", () => {
    expect(matchesColumnFilter("abc", "currency", f("a", "z"))).toBe(true);
    expect(matchesColumnFilter("abc", "currency", f("b", "z"))).toBe(false);
  });
});
