// Column summary statistics (v1.4.0): what a column contains at a glance —
// detected type, count, empty cells, distinct values, min/max/mean/median for
// numeric and date columns, and the most frequent values.
import {
  parseDateValue,
  parseMoneyValue,
  moneyFormatOf,
  formatMoneyValue,
  type ColumnType,
} from "./columnTypes";
import { isBlankValue } from "./columnFilters";

export interface ColumnStats {
  column: string;
  type: ColumnType;
  count: number;
  empty: number;
  distinct: number;
  min: string | null;
  max: string | null;
  mean: string | null;
  median: string | null;
  top: { value: string; count: number }[];
}

const TOP_N = 5;

export function computeColumnStats(
  rows: Record<string, unknown>[],
  column: string,
  type: ColumnType,
): ColumnStats {
  let empty = 0;
  let min: number | null = null;
  let max: number | null = null;
  const summands: number[] = [];
  const freq = new Map<string, number>();
  const moneyFormat = type === "currency" ? moneyFormatOf(rows.map((r) => r[column])) : null;

  for (const row of rows) {
    const v = row[column];
    if (isBlankValue(v)) {
      empty++;
      continue;
    }
    const s = String(v);
    freq.set(s, (freq.get(s) ?? 0) + 1);
    if (type === "integer" || type === "decimal" || type === "date" || type === "currency") {
      const n =
        type === "date"
          ? parseDateValue(v)
          : type === "currency"
            ? parseMoneyValue(v)
            : Number(s.trim());
      if (n !== null && Number.isFinite(n)) {
        summands.push(n);
        min = min === null ? n : Math.min(min, n);
        max = max === null ? n : Math.max(max, n);
      }
    }
  }

  const top = Array.from(freq.entries())
    .map(([value, count]) => ({ value, count }))
    .sort((a, b) => b.count - a.count || a.value.localeCompare(b.value))
    .slice(0, TOP_N);

  const fmt = (n: number | null): string | null => {
    if (n === null) return null;
    if (type === "date") {
      const d = new Date(n);
      const yyyy = d.getFullYear();
      const mm = String(d.getMonth() + 1).padStart(2, "0");
      const dd = String(d.getDate()).padStart(2, "0");
      return `${yyyy}-${mm}-${dd}`;
    }
    if (type === "currency" && moneyFormat) {
      return formatMoneyValue(n, moneyFormat.currency, moneyFormat.symbolAfter);
    }
    return String(Math.round(n * 1000) / 1000);
  };

  let mean: string | null = null;
  let median: string | null = null;
  if (summands.length > 0) {
    const sorted = [...summands].sort((a, b) => a - b);
    const total = summands.reduce((a, b) => a + b, 0);
    mean = fmt(total / summands.length);
    const mid = Math.floor(sorted.length / 2);
    const med = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    median = fmt(med);
  }

  return {
    column,
    type,
    count: rows.length - empty,
    empty,
    distinct: freq.size,
    min: fmt(min),
    max: fmt(max),
    mean,
    median,
    top,
  };
}

export function computeAllColumnStats(
  rows: Record<string, unknown>[],
  columns: string[],
  columnTypes: Record<string, ColumnType>,
): ColumnStats[] {
  return columns.map((c) => computeColumnStats(rows, c, columnTypes[c] ?? "string"));
}
