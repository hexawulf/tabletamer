// Per-column filters (v1.4.0). Filters AND-combine with the global search:
// a row must match the search query AND every active column filter.
//
// Operators:
//   contains / equals — text match (case-insensitive)
//   range             — numeric or date range, blank bound = unbounded
//   empty / nonempty  — blank-cell checks, work on every column type
import { parseDateValue, parseMoneyValue, type ColumnType } from "./columnTypes";

export type ColumnFilterOp = "contains" | "equals" | "range" | "empty" | "nonempty";

export interface ColumnFilter {
  op: ColumnFilterOp;
  value?: string; // contains / equals
  from?: string; // range lower bound (raw cell text)
  to?: string; // range upper bound
}

export const isBlankValue = (v: unknown) =>
  v === null || v === undefined || String(v).trim() === "";

export function isFilterActive(filter: ColumnFilter | undefined | null): boolean {
  if (!filter) return false;
  switch (filter.op) {
    case "empty":
    case "nonempty":
      return true;
    case "range":
      return (filter.from ?? "").trim() !== "" || (filter.to ?? "").trim() !== "";
    default:
      return (filter.value ?? "").trim() !== "";
  }
}

// Validate a filter object coming from localStorage (untrusted shape).
export function sanitizeFilter(raw: unknown): ColumnFilter | null {
  if (!raw || typeof raw !== "object") return null;
  const f = raw as Record<string, unknown>;
  const op = f.op;
  if (op === "empty" || op === "nonempty") return { op };
  if (op === "contains" || op === "equals") {
    return typeof f.value === "string" ? { op, value: f.value } : null;
  }
  if (op === "range") {
    const from = typeof f.from === "string" ? f.from : "";
    const to = typeof f.to === "string" ? f.to : "";
    if (from.trim() === "" && to.trim() === "") return null;
    return { op: "range", from, to };
  }
  return null;
}

const textMatch = (cellText: string, filter: ColumnFilter): boolean => {
  const needle = (filter.value ?? "").trim().toLowerCase();
  if (needle === "") return true;
  const hay = cellText.toLowerCase();
  return filter.op === "equals" ? hay === needle : hay.includes(needle);
};

// Numeric / date / money bound comparison. Returns null when the bound is not
// usable for the column type (treated as unbounded so a bad bound never
// hides rows). For currency columns the bound may be a money string ("$10")
// or a plain number ("10").
function boundFor(type: ColumnType, bound: string | undefined): number | null {
  const s = (bound ?? "").trim();
  if (s === "") return null;
  if (type === "date") return parseDateValue(s);
  if (type === "currency") {
    const m = parseMoneyValue(s);
    if (m !== null) return m;
  }
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function cellNumber(type: ColumnType, value: unknown): number | null {
  if (isBlankValue(value)) return null;
  if (type === "date") return parseDateValue(value);
  if (type === "currency") return parseMoneyValue(value);
  const n = Number(String(value).trim());
  return Number.isFinite(n) ? n : null;
}

export function matchesColumnFilter(
  value: unknown,
  type: ColumnType,
  filter: ColumnFilter,
): boolean {
  if (filter.op === "empty") return isBlankValue(value);
  if (filter.op === "nonempty") return !isBlankValue(value);
  if (isBlankValue(value)) return false; // text/range never match blanks

  if (filter.op === "contains" || filter.op === "equals") {
    return textMatch(String(value), filter);
  }

  // range
  const cell = cellNumber(type, value);
  if (cell === null) {
    // Non-numeric cell in a numeric column: fall back to string compare so the
    // filter still does something predictable instead of hiding the row.
    const s = String(value);
    const from = (filter.from ?? "").trim();
    const to = (filter.to ?? "").trim();
    if (from !== "" && s.localeCompare(from) < 0) return false;
    if (to !== "" && s.localeCompare(to) > 0) return false;
    return true;
  }
  const from = boundFor(type, filter.from);
  const to = boundFor(type, filter.to);
  if (from !== null && cell < from) return false;
  if (to !== null && cell > to) return false;
  return true;
}

export function applyColumnFilters<T extends Record<string, unknown>>(
  rows: T[],
  columnTypes: Record<string, ColumnType>,
  filters: Record<string, ColumnFilter>,
): T[] {
  const active = Object.entries(filters).filter(([, f]) => isFilterActive(f));
  if (active.length === 0) return [...rows];
  return rows.filter((row) =>
    active.every(([column, filter]) =>
      matchesColumnFilter(row[column], columnTypes[column] ?? "string", filter),
    ),
  );
}
