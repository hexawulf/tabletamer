// v1.4.0: per-column filters, the storage v1→v2 migration, and dedupe,
// at the context level.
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

describe("column filters", () => {
  it("a column filter narrows the filtered rows and combines with search", async () => {
    const api = harness();
    await act(async () => {
      await api.current!.loadCSV(csvFile("name,age\nAlice,30\nbob,25\nCarol,41\n"));
    });
    await act(async () => {
      api.current!.setColumnFilter("age", { op: "range", from: "26", to: "40" });
    });
    expect(api.current!.filteredRowCount).toBe(1);
    expect(api.current!.filteredRows[0].name).toBe("Alice");
    expect(api.current!.activeFilterCount).toBe(1);

    // Search AND filter: "a" matches Alice and Carol by text, filter keeps Alice.
    await act(async () => {
      api.current!.updateSearch("a");
    });
    expect(api.current!.filteredRowCount).toBe(1);
    expect(api.current!.filteredRows[0].name).toBe("Alice");
  });

  it("clearing one filter restores rows; clearColumnFilters resets all", async () => {
    const api = harness();
    await act(async () => {
      await api.current!.loadCSV(csvFile("name,age\nAlice,30\nbob,25\nCarol,41\n"));
    });
    await act(async () => {
      api.current!.setColumnFilter("age", { op: "range", from: "26", to: "40" });
      api.current!.setColumnFilter("name", { op: "contains", value: "ali" });
    });
    expect(api.current!.activeFilterCount).toBe(2);
    expect(api.current!.filteredRowCount).toBe(1);
    await act(async () => {
      api.current!.setColumnFilter("name", null);
    });
    expect(api.current!.activeFilterCount).toBe(1);
    expect(api.current!.filteredRowCount).toBe(1); // Alice only (range still active)
    await act(async () => {
      api.current!.clearColumnFilters();
    });
    expect(api.current!.activeFilterCount).toBe(0);
    expect(api.current!.filteredRowCount).toBe(3);
  });

  it("an inactive filter is not stored", async () => {
    const api = harness();
    await act(async () => {
      await api.current!.loadCSV(csvFile("a\n1\n2\n"));
    });
    await act(async () => {
      api.current!.setColumnFilter("a", { op: "contains", value: "  " });
    });
    expect(api.current!.activeFilterCount).toBe(0);
    expect(api.current!.filteredRowCount).toBe(2);
  });

  it("filters persist to localStorage with storageVersion 2", async () => {
    const api = harness();
    await act(async () => {
      await api.current!.loadCSV(csvFile("name,age\nAlice,30\nbob,25\n"));
    });
    await act(async () => {
      api.current!.setColumnFilter("age", { op: "range", from: "26" });
    });
    const saved = JSON.parse(localStorage.getItem("tableTamerData") as string);
    expect(saved.storageVersion).toBe(2);
    expect(saved.columnFilters.age).toEqual({ op: "range", from: "26", to: undefined });
  });
});

describe("storage migration v1 → v2", () => {
  it("a 1.3.2 stored shape (no storageVersion, no columnFilters) loads intact", async () => {
    // Exactly the shape v1.3.2 wrote.
    localStorage.setItem(
      "tableTamerData",
      JSON.stringify({
        data: [
          { a: "x", b: "1" },
          { a: "y", b: "2" },
        ],
        columns: ["a", "b"],
        columnVisibility: { a: true, b: false },
        fileName: "old.csv",
        sortColumn: "a",
        sortDirection: "desc",
        pageSize: 10,
      }),
    );
    const api = harness();
    await act(async () => {});
    expect(api.current!.hasData).toBe(true);
    expect(api.current!.data).toHaveLength(2);
    expect(api.current!.columns).toEqual(["a", "b"]);
    expect(api.current!.fileName).toBe("old.csv");
    expect(api.current!.sortColumn).toBe("a");
    expect(api.current!.sortDirection).toBe("desc");
    expect(api.current!.pageSize).toBe(10);
    expect(api.current!.columnVisibility.b).toBe(false);
    expect(api.current!.columnFilters).toEqual({});
    // And the next save is v2.
    await act(async () => {
      api.current!.updateSearch("x");
    });
    const saved = JSON.parse(localStorage.getItem("tableTamerData") as string);
    expect(saved.storageVersion).toBe(2);
    expect(saved.data).toHaveLength(2);
  });

  it("malformed stored filters are dropped but data survives", async () => {
    localStorage.setItem(
      "tableTamerData",
      JSON.stringify({
        storageVersion: 2,
        data: [{ a: "1" }],
        columns: ["a"],
        columnFilters: { a: { op: "hack" }, b: { op: "contains", value: "x" } },
      }),
    );
    const api = harness();
    await act(async () => {});
    expect(api.current!.hasData).toBe(true);
    expect(api.current!.data).toHaveLength(1);
    // "b" is not a column; "a" is malformed → no active filters.
    expect(api.current!.columnFilters).toEqual({});
  });

  it("a valid stored filter is restored and applied", async () => {
    localStorage.setItem(
      "tableTamerData",
      JSON.stringify({
        storageVersion: 2,
        data: [
          { a: "1", n: "10" },
          { a: "2", n: "20" },
          { a: "3", n: "30" },
        ],
        columns: ["a", "n"],
        columnFilters: { n: { op: "range", from: "15", to: "" } },
      }),
    );
    const api = harness();
    await act(async () => {});
    expect(api.current!.filteredRowCount).toBe(2);
    expect(api.current!.activeFilterCount).toBe(1);
  });
});

describe("removeDuplicateRows", () => {
  it("removes duplicates on all columns and reports the count", async () => {
    const api = harness();
    await act(async () => {
      await api.current!.loadCSV(csvFile("a,b\n1,x\n2,y\n1,x\n3,z\n2,y\n"));
    });
    let removed = 0;
    await act(async () => {
      removed = api.current!.removeDuplicateRows(["a", "b"]);
    });
    expect(removed).toBe(2);
    expect(api.current!.data).toHaveLength(3);
    expect(api.current!.filteredRowCount).toBe(3);
  });

  it("removing with no duplicates keeps the data and returns 0", async () => {
    const api = harness();
    await act(async () => {
      await api.current!.loadCSV(csvFile("a\n1\n2\n3\n"));
    });
    let removed = -1;
    await act(async () => {
      removed = api.current!.removeDuplicateRows(["a"]);
    });
    expect(removed).toBe(0);
    expect(api.current!.data).toHaveLength(3);
  });
});
