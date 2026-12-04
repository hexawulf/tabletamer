// Remove duplicate rows (v1.4.0): rows whose values are equal on ALL chosen
// columns are duplicates; the first occurrence is kept, later ones removed.
// The key is built with JSON.stringify of the cell values, so object identity
// never matters and "__proto__"-style keys cannot corrupt it.

export interface DedupeResult<T> {
  kept: T[];
  removedCount: number;
}

export function duplicateRowIndexes<T extends Record<string, unknown>>(
  rows: T[],
  columns: string[],
): Set<number> {
  const seen = new Set<string>();
  const dupes = new Set<number>();
  if (columns.length === 0) return dupes;
  rows.forEach((row, index) => {
    const key = JSON.stringify(columns.map((c) => row[c] ?? null));
    if (seen.has(key)) {
      dupes.add(index);
    } else {
      seen.add(key);
    }
  });
  return dupes;
}

export function dedupeRows<T extends Record<string, unknown>>(
  rows: T[],
  columns: string[],
): DedupeResult<T> {
  const dupes = duplicateRowIndexes(rows, columns);
  if (dupes.size === 0) return { kept: [...rows], removedCount: 0 };
  const kept = rows.filter((_, index) => !dupes.has(index));
  return { kept, removedCount: dupes.size };
}
