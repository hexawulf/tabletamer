// Audit 2026-12-04 regression tests (TT-A-01, TT-A-03) at the context level.
import { act, render } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { TableProvider, useTableContext } from "./TableContext";

function harness() {
  const api: { current: ReturnType<typeof useTableContext> | null } = { current: null };
  function Probe() {
    api.current = useTableContext();
    return null;
  }
  render(
    <TableProvider>
      <Probe />
    </TableProvider>,
  );
  return api;
}

function csvFile(text: string, name = "test.csv") {
  return new File([text], name, { type: "text/csv" });
}

beforeEach(() => {
  localStorage.clear();
});

describe("TT-A-01: reserved column names survive parsing", () => {
  it('a "__proto__" header is renamed, not dropped, and its values are kept', async () => {
    const api = harness();
    await act(async () => {
      await api.current!.loadCSV(
        csvFile("__proto__,name,constructor\npolluted,alice,obj\nx,y,z\n"),
      );
    });
    expect(api.current!.columns).toEqual(["__proto__ (column)", "name", "constructor (column)"]);
    expect(api.current!.data).toHaveLength(2);
    expect(api.current!.data[0]["__proto__ (column)"]).toBe("polluted");
    expect(api.current!.data[1]["constructor (column)"]).toBe("z");
    // Nothing leaked onto Object.prototype.
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });

  it("duplicate headers are disambiguated instead of overwriting each other", async () => {
    const api = harness();
    await act(async () => {
      await api.current!.loadCSV(csvFile("a,a\n1,2\n"));
    });
    expect(api.current!.columns).toEqual(["a", "a 2"]);
    expect(api.current!.data[0].a).toBe("1");
    expect(api.current!.data[0]["a 2"]).toBe("2");
  });

  it("a stored blob with a reserved column name is sanitized on restore", async () => {
    localStorage.setItem(
      "tableTamerData",
      JSON.stringify({
        storageVersion: 2,
        data: [JSON.parse('{"__proto__":"v1","a":"x"}'), { a: "y" }],
        columns: ["__proto__", "a"],
      }),
    );
    const api = harness();
    await act(async () => {});
    expect(api.current!.hasData).toBe(true);
    expect(api.current!.columns).toEqual(["__proto__ (column)", "a"]);
    expect(api.current!.data[0]["__proto__ (column)"]).toBe("v1");
    expect(api.current!.data[0].a).toBe("x");
    expect(({} as Record<string, unknown>).v1).toBeUndefined();
  });

  it("restore keeps ordinary columns named like Object.prototype members (toString)", async () => {
    // Audit fix (Claude): the remap looked up mapping[key] without an own-property
    // check, so a "toString" column next to a reserved one was renamed to the
    // inherited function's source text.
    localStorage.setItem(
      "tableTamerData",
      JSON.stringify({
        data: [JSON.parse('{"__proto__":"p","toString":"t","valueOf":"v"}')],
        columns: ["__proto__", "toString", "valueOf"],
      }),
    );
    const api = harness();
    await act(async () => {});
    expect(api.current!.columns).toEqual(["__proto__ (column)", "toString", "valueOf"]);
    expect(api.current!.data[0].toString).toBe("t");
    expect(api.current!.data[0].valueOf).toBe("v");
  });

  it("restore without a stored column list keeps a reserved column's values", async () => {
    // Audit fix (Claude): columns derived from the rows were renamed, but the
    // rows kept the old key, so the column showed up empty.
    localStorage.setItem(
      "tableTamerData",
      JSON.stringify({ data: [{ constructor: "c1", a: "x" }] }),
    );
    const api = harness();
    await act(async () => {});
    expect(api.current!.columns).toEqual(["constructor (column)", "a"]);
    expect(api.current!.data[0]["constructor (column)"]).toBe("c1");
    expect(api.current!.data[0].a).toBe("x");
  });
});

describe("TT-A-03: oversized stored blobs are rejected before parsing", () => {
  it("a stored value above the size cap is dropped without crashing", async () => {
    // 4 MB + 1 chars — above MAX_STORED_CHARS, no JSON.parse of it happens.
    const huge = "x".repeat(4 * 1024 * 1024 + 1);
    localStorage.setItem("tableTamerData", huge);
    const api = harness();
    await act(async () => {});
    expect(api.current!.hasData).toBe(false);
    expect(localStorage.getItem("tableTamerData")).toBeNull();
  });

  it("a corrupt stored value is dropped without crashing", async () => {
    localStorage.setItem("tableTamerData", "{not json");
    const api = harness();
    await act(async () => {});
    expect(api.current!.hasData).toBe(false);
    expect(localStorage.getItem("tableTamerData")).toBeNull();
  });
});
