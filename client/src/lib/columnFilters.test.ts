import { describe, expect, it } from "vitest";
import {
  applyColumnFilters,
  isFilterActive,
  matchesColumnFilter,
  sanitizeFilter,
  type ColumnFilter,
} from "./columnFilters";
import type { ColumnType } from "./columnTypes";

const rows = [
  { name: "Alice", age: "30", joined: "2024-01-15", note: "" },
  { name: "bob", age: "25", joined: "2023-12-01", note: "vip" },
  { name: "Carol", age: "41", joined: "2024-03-02", note: "" },
  { name: "dave", age: "", joined: "2022-06-30", note: "vip" },
];
const types: Record<string, ColumnType> = {
  name: "string",
  age: "integer",
  joined: "date",
  note: "string",
};

describe("isFilterActive", () => {
  it("treats empty/incomplete filters as inactive", () => {
    expect(isFilterActive(undefined)).toBe(false);
    expect(isFilterActive({ op: "contains", value: "  " })).toBe(false);
    expect(isFilterActive({ op: "range", from: "", to: "" })).toBe(false);
    expect(isFilterActive({ op: "contains", value: "a" })).toBe(true);
    expect(isFilterActive({ op: "range", from: "1" })).toBe(true);
    expect(isFilterActive({ op: "empty" })).toBe(true);
  });
});

describe("sanitizeFilter (untrusted stored shape)", () => {
  it("keeps well-formed filters and drops malformed ones", () => {
    expect(sanitizeFilter({ op: "empty" })).toEqual({ op: "empty" });
    expect(sanitizeFilter({ op: "contains", value: "x" })).toEqual({ op: "contains", value: "x" });
    expect(sanitizeFilter({ op: "range", from: "1", to: "9" })).toEqual({
      op: "range",
      from: "1",
      to: "9",
    });
    expect(sanitizeFilter({ op: "range", from: "", to: "" })).toBeNull();
    expect(sanitizeFilter({ op: "contains", value: 42 })).toBeNull();
    expect(sanitizeFilter({ op: "hack" })).toBeNull();
    expect(sanitizeFilter("nope")).toBeNull();
    expect(sanitizeFilter(null)).toBeNull();
  });
});

describe("matchesColumnFilter", () => {
  it("contains is case-insensitive", () => {
    const f: ColumnFilter = { op: "contains", value: "ALI" };
    expect(matchesColumnFilter("Alice", "string", f)).toBe(true);
    expect(matchesColumnFilter("bob", "string", f)).toBe(false);
  });

  it("equals is exact and case-insensitive", () => {
    const f: ColumnFilter = { op: "equals", value: "BOB" };
    expect(matchesColumnFilter("bob", "string", f)).toBe(true);
    expect(matchesColumnFilter("bobby", "string", f)).toBe(false);
  });

  it("range compares numbers numerically and dates chronologically", () => {
    const age: ColumnFilter = { op: "range", from: "26", to: "40" };
    expect(matchesColumnFilter("30", "integer", age)).toBe(true);
    expect(matchesColumnFilter("25", "integer", age)).toBe(false);
    expect(matchesColumnFilter("41", "integer", age)).toBe(false);

    const date: ColumnFilter = { op: "range", from: "2024-01-01", to: "2024-12-31" };
    expect(matchesColumnFilter("2024-01-15", "date", date)).toBe(true);
    expect(matchesColumnFilter("2023-12-01", "date", date)).toBe(false);
  });

  it("range with one blank bound is unbounded on that side", () => {
    const f: ColumnFilter = { op: "range", from: "30", to: "" };
    expect(matchesColumnFilter("41", "integer", f)).toBe(true);
    expect(matchesColumnFilter("25", "integer", f)).toBe(false);
  });

  it("empty / nonempty match blank cells", () => {
    expect(matchesColumnFilter("", "string", { op: "empty" })).toBe(true);
    expect(matchesColumnFilter(null, "string", { op: "empty" })).toBe(true);
    expect(matchesColumnFilter("vip", "string", { op: "empty" })).toBe(false);
    expect(matchesColumnFilter("vip", "string", { op: "nonempty" })).toBe(true);
    expect(matchesColumnFilter("  ", "string", { op: "nonempty" })).toBe(false);
  });

  it("text and range filters never match blank cells", () => {
    expect(matchesColumnFilter("", "string", { op: "contains", value: "a" })).toBe(false);
    expect(matchesColumnFilter("", "integer", { op: "range", from: "1" })).toBe(false);
  });
});

describe("applyColumnFilters", () => {
  it("AND-combines multiple column filters", () => {
    const filters: Record<string, ColumnFilter> = {
      name: { op: "contains", value: "a" },
      note: { op: "nonempty" },
    };
    const out = applyColumnFilters(rows, types, filters);
    // Alice (note empty) excluded; bob matches name but note=vip... "bob" contains "a"? no.
    expect(out.map((r) => r.name)).toEqual(["dave"]);
  });

  it("returns a copy of all rows when no filter is active", () => {
    const out = applyColumnFilters(rows, types, { name: { op: "contains", value: "" } });
    expect(out).toHaveLength(rows.length);
    expect(out).not.toBe(rows);
  });
});
