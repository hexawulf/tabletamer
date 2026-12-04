import { describe, expect, it } from "vitest";
import { remapRowKeys, sanitizeColumnName, sanitizeColumns } from "./safeColumns";

describe("sanitizeColumnName", () => {
  it("leaves normal names untouched", () => {
    const taken = new Set<string>();
    expect(sanitizeColumnName("email", taken)).toBe("email");
    expect([...taken]).toEqual(["email"]);
  });

  it("renames reserved names so they become safe own keys", () => {
    const taken = new Set<string>();
    expect(sanitizeColumnName("__proto__", taken)).toBe("__proto__ (column)");
    expect(sanitizeColumnName("constructor", taken)).toBe("constructor (column)");
    expect(sanitizeColumnName("prototype", taken)).toBe("prototype (column)");
  });

  it("deduplicates repeated headers", () => {
    const taken = new Set<string>();
    expect(sanitizeColumnName("a", taken)).toBe("a");
    expect(sanitizeColumnName("a", taken)).toBe("a 2");
    expect(sanitizeColumnName("a", taken)).toBe("a 3");
  });

  it("deduplicates a reserved name that was already renamed", () => {
    const taken = new Set<string>();
    expect(sanitizeColumnName("__proto__", taken)).toBe("__proto__ (column)");
    expect(sanitizeColumnName("__proto__", taken)).toBe("__proto__ (column) 2");
  });
});

describe("sanitizeColumns + remapRowKeys", () => {
  it("maps reserved stored columns and remaps row keys without losing data", () => {
    const { columns, mapping } = sanitizeColumns(["a", "__proto__", "b"]);
    expect(columns).toEqual(["a", "__proto__ (column)", "b"]);
    // Read via the own property (an object literal would hit the setter).
    expect(Object.keys(mapping)).toEqual(["__proto__"]);
    expect(mapping["__proto__"]).toBe("__proto__ (column)");

    // Simulate a JSON.parse'd row that owns a real "__proto__" data property.
    const stored = JSON.parse('{"__proto__":"secret-value","a":"1"}');
    expect(Object.prototype.hasOwnProperty.call(stored, "__proto__")).toBe(true);
    const remapped = remapRowKeys(stored, mapping);
    expect(remapped["__proto__ (column)"]).toBe("secret-value");
    expect(remapped.a).toBe("1");
    // The remapped object must not pollute Object.prototype.
    expect(({} as Record<string, unknown>).secret).toBeUndefined();
    expect(Object.keys(remapped)).toContain("__proto__ (column)");
  });

  it("returns the row unchanged when no key needs remapping", () => {
    const row = { a: "1" };
    expect(remapRowKeys(row, {})).toBe(row);
  });
});
