import { describe, expect, it } from "vitest";
import { dedupeRows, duplicateRowIndexes } from "./dedupe";

const rows = [
  { a: "1", b: "x" },
  { a: "2", b: "y" },
  { a: "1", b: "x" }, // duplicate of row 0 on [a,b]
  { a: "1", b: "z" }, // duplicate of row 0 on [a] only
  { a: "3", b: "x" },
];

describe("duplicateRowIndexes", () => {
  it("marks later occurrences of full-key duplicates", () => {
    expect([...duplicateRowIndexes(rows, ["a", "b"])]).toEqual([2]);
  });

  it("detects duplicates on a chosen subset of columns", () => {
    expect([...duplicateRowIndexes(rows, ["a"])].sort()).toEqual([2, 3]);
  });

  it("returns an empty set when there are no duplicates or no columns", () => {
    expect(duplicateRowIndexes([{ a: "1" }], ["a"]).size).toBe(0);
    expect(duplicateRowIndexes(rows, []).size).toBe(0);
  });

  it("treats missing values as equal (null-normalised key)", () => {
    const r = [{ a: "1" }, { a: undefined }, {}];
    // Row 1 is the first null occurrence (kept); row 2 duplicates it.
    expect([...duplicateRowIndexes(r, ["a"])]).toEqual([2]);
  });
});

describe("dedupeRows", () => {
  it("keeps the first occurrence and reports the removed count", () => {
    const { kept, removedCount } = dedupeRows(rows, ["a", "b"]);
    expect(removedCount).toBe(1);
    expect(kept).toHaveLength(4);
    expect(kept[0]).toEqual({ a: "1", b: "x" });
  });

  it("returns a copy with removedCount 0 when nothing is duplicate", () => {
    const { kept, removedCount } = dedupeRows([{ a: "1" }, { a: "2" }], ["a"]);
    expect(removedCount).toBe(0);
    expect(kept).toHaveLength(2);
  });
});
