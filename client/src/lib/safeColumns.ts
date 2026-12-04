// Safe column names (audit 2026-12-04, finding TT-A-01).
//
// A CSV header named "__proto__" makes PapaParse assign row["__proto__"] =
// value, which does NOT create an own property on a plain object: the column
// and all its values silently disappear from the parsed rows (verified against
// papaparse 5.7). "constructor" / "prototype" survive as keys but are dangerous
// in downstream object writes (acc[column] = ...) because the assignment hits
// the inherited accessor/property. The same applies to a hand-crafted
// localStorage blob restored via JSON.parse.
//
// Fix: rename reserved (and duplicate) header names at parse time via
// PapaParse's transformHeader, and sanitize stored columns on restore,
// remapping the row keys. No user data is dropped.

export const RESERVED_COLUMN_NAMES = new Set(["__proto__", "constructor", "prototype"]);

/**
 * Returns a column name that is safe to use as an object key. Reserved names
 * get a " (column)" suffix; duplicates get a numeric suffix. `taken` is the
 * set of names already used and is updated in place.
 */
export function sanitizeColumnName(name: string, taken: Set<string>): string {
  let candidate = name;
  if (RESERVED_COLUMN_NAMES.has(name)) {
    candidate = `${name} (column)`;
  }
  if (candidate !== name || taken.has(candidate)) {
    let i = 2;
    let next = candidate;
    while (taken.has(next)) {
      next = `${candidate} ${i}`;
      i++;
    }
    candidate = next;
  }
  taken.add(candidate);
  return candidate;
}

/**
 * Sanitizes a list of column names (e.g. from a stored blob), returning the
 * new names plus a mapping from old to new name for remapping row keys.
 */
export function sanitizeColumns(columns: string[]): {
  columns: string[];
  mapping: Record<string, string>;
} {
  const taken = new Set<string>();
  // Built with defineProperty: a plain `mapping["__proto__"] = ...` assignment
  // would hit the inherited setter and silently lose the entry.
  const mapping: Record<string, string> = {};
  const out = columns.map((name) => {
    const safe = sanitizeColumnName(name, taken);
    if (safe !== name) {
      Object.defineProperty(mapping, name, {
        value: safe,
        enumerable: true,
        writable: true,
        configurable: true,
      });
    }
    return safe;
  });
  return { columns: out, mapping };
}

/**
 * Rebuilds a row object with sanitized keys. Uses defineProperty so a
 * "__proto__" key becomes a real own data property instead of hitting the
 * inherited setter.
 */
export function remapRowKeys<T extends Record<string, unknown>>(
  row: T,
  mapping: Record<string, string>,
): T {
  const entries = Object.entries(row);
  // Own-property lookups only: mapping["toString"] would otherwise return the
  // inherited Object.prototype function and rename an ordinary column.
  const needsRemap = entries.some(([k]) => Object.hasOwn(mapping, k));
  if (!needsRemap) return row;
  const out: Record<string, unknown> = {};
  for (const [key, value] of entries) {
    const target = Object.hasOwn(mapping, key) ? mapping[key] : key;
    Object.defineProperty(out, target, {
      value,
      enumerable: true,
      writable: true,
      configurable: true,
    });
  }
  return out as T;
}
