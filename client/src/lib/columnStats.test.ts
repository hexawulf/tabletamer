import { describe, expect, it } from "vitest";
import { computeAllColumnStats, computeColumnStats } from "./columnStats";

const rows = [
  { name: "Alice", age: "30", joined: "2024-01-15", active: "yes" },
  { name: "bob", age: "25", joined: "2023-12-01", active: "no" },
  { name: "Carol", age: "41", joined: "2024-03-02", active: "yes" },
  { name: "bob", age: "", joined: "2022-06-30", active: "yes" },
];

describe("computeColumnStats", () => {
  it("counts filled, empty and distinct values", () => {
    const s = computeColumnStats(rows, "name", "string");
    expect(s.count).toBe(4);
    expect(s.empty).toBe(0);
    expect(s.distinct).toBe(3);
  });

  it("counts empty cells", () => {
    const s = computeColumnStats(rows, "age", "integer");
    expect(s.count).toBe(3);
    expect(s.empty).toBe(1);
    expect(s.distinct).toBe(3);
  });

  it("computes min/max/mean/median for numeric columns", () => {
    const s = computeColumnStats(rows, "age", "integer");
    expect(s.min).toBe("25");
    expect(s.max).toBe("41");
    // (30+25+41)/3 = 32
    expect(s.mean).toBe("32");
    // median of [25,30,41] = 30
    expect(s.median).toBe("30");
  });

  it("formats date min/max as ISO dates", () => {
    const s = computeColumnStats(rows, "joined", "date");
    expect(s.min).toBe("2022-06-30");
    expect(s.max).toBe("2024-03-02");
  });

  it("reports top values by frequency", () => {
    const s = computeColumnStats(rows, "name", "string");
    expect(s.top[0]).toEqual({ value: "bob", count: 2 });
  });

  it("returns null stats for a fully empty column", () => {
    const s = computeColumnStats([{ x: "" }, { x: " " }], "x", "string");
    expect(s.count).toBe(0);
    expect(s.empty).toBe(2);
    expect(s.min).toBeNull();
    expect(s.mean).toBeNull();
    expect(s.top).toEqual([]);
  });
});

describe("computeAllColumnStats", () => {
  it("computes stats for every column", () => {
    const all = computeAllColumnStats(rows, ["name", "age"], {
      name: "string",
      age: "integer",
    });
    expect(all.map((s) => s.column)).toEqual(["name", "age"]);
  });
});
