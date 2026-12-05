// Column type detection and a typed comparator (TT-04).
//
// Ported from the old lib/csvUtils.detectColumnTypes, then extended so sorting
// is stable and type-aware. Values are strings (TT-02 disabled dynamicTyping),
// so detection and comparison work on string content.
//
// Date choice: ISO (YYYY-MM-DD) is parsed as-is. For slash/dash dd?/mm?/yyyy
// forms we read them as DAY-FIRST (DD/MM/YYYY), which matches the operator's
// locale; an ambiguous value like 03/04/2026 is treated as 3 April 2026.

export type ColumnType =
  "integer" | "decimal" | "date" | "boolean" | "currency" | "string" | "unknown";

const DATE_ISO = /^\d{4}-\d{2}-\d{2}(?:[T ]\d{2}:\d{2}(?::\d{2})?)?$/;
const DATE_SLASH = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/;
const BOOLEANS = new Set(["true", "false", "yes", "no"]);

// Money (currency) values, v1.5.0. One parser is used by detection, sort,
// summary and the number-range filter.
//
// Accepted: an optional +/- sign, one leading or trailing symbol from
// $ € £ ¥, or a 3-letter ISO code prefix ("USD 12.50"), thousands
// separators "," with "." decimals, and accounting negatives "(5.00)" /
// "-$5.00" / "($5.00)". Rejected (the column stays "string"): "$abc",
// "1.2.3", "$", phone numbers, IPs, mixed currencies in one column, and the
// ambiguous European "1.234,56" (dot as thousands separator) — it is never
// misparsed, it just is not money. Plain numbers without any currency
// marker are NOT money (they stay integer/decimal).
const MONEY_SYMBOLS = new Set(["$", "€", "£", "¥"]);
// ISO 4217 codes, upper case only, so label columns like "Day 1", "Row 10"
// or "cup 3" never read as money. Intl knows the real code list; the
// fallback covers runtimes without Intl.supportedValuesOf.
const ISO_CODES: ReadonlySet<string> | null = (() => {
  try {
    const intl = Intl as unknown as { supportedValuesOf?: (k: string) => string[] };
    return intl.supportedValuesOf ? new Set(intl.supportedValuesOf("currency")) : null;
  } catch {
    return null;
  }
})();
const FALLBACK_ISO = new Set(["USD", "EUR", "GBP", "JPY", "CNY", "TWD", "CHF", "CAD", "AUD"]);
const isIsoCode = (c: string) => (ISO_CODES ?? FALLBACK_ISO).has(c);
// A money value without any marker is only accepted in the accounting form
// "(5.00)" with exactly two decimals; "(1)" footnotes and "-5" are not money.
const BARE_ACCOUNTING = /^\d{1,3}(?:,\d{3})*\.\d{2}$|^\d+\.\d{2}$/;
// Digits with optional "," thousands groups and optional "." decimals.
const MONEY_NUMBER = /^\d{1,3}(?:,\d{3})+(?:\.\d+)?$|^\d+(?:\.\d+)?$/;

export interface ParsedMoney {
  value: number;
  currency: string; // symbol, ISO code, or "" for a bare accounting negative
  symbolAfter: boolean; // trailing symbol ("5.00€")
}

function parseMoney(value: unknown): ParsedMoney | null {
  if (isBlank(value)) return null;
  let s = String(value).trim();
  let negative = false;
  const paren = /^\((.*)\)$/.exec(s);
  if (paren) {
    negative = true;
    s = paren[1].trim();
  }
  const sign = /^([+-])\s*(.*)$/.exec(s);
  if (sign) {
    if (sign[1] === "-") negative = !negative;
    s = sign[2].trim();
  }
  if (s === "") return null;

  let currency: string | null = null;
  let symbolAfter = false;
  const first = s[0];
  const last = s[s.length - 1];
  if (MONEY_SYMBOLS.has(first)) {
    currency = first;
    s = s.slice(1).trim();
    // Sign after the symbol ("$-5.00") is also accepted.
    const sign2 = /^([+-])\s*(.*)$/.exec(s);
    if (sign2) {
      if (sign2[1] === "-") negative = !negative;
      s = sign2[2].trim();
    }
  } else if (MONEY_SYMBOLS.has(last)) {
    currency = last;
    symbolAfter = true;
    s = s.slice(0, -1).trim();
  } else {
    const code = /^([A-Z]{3})\s+(.+)$/.exec(s);
    if (code && isIsoCode(code[1])) {
      currency = code[1];
      s = code[2].trim();
    }
  }
  if (currency === null) {
    // A bare accounting negative "(5.00)" is money without a marker ("").
    // It may join a column of one marked currency (see detectColumnType).
    if (!paren || sign || !BARE_ACCOUNTING.test(s)) return null;
    currency = "";
  }
  if (!MONEY_NUMBER.test(s)) return null;
  const n = Number(s.replace(/,/g, ""));
  if (!Number.isFinite(n)) return null;
  return { value: negative ? -n : n, currency, symbolAfter };
}

/** Numeric value of a money cell, or null when it is not a money value. */
export function parseMoneyValue(value: unknown): number | null {
  return parseMoney(value)?.value ?? null;
}

/** Currency marker of a money cell (symbol / ISO code / ""), or null. */
export function moneyCurrencyOf(value: unknown): string | null {
  return parseMoney(value)?.currency ?? null;
}

/** The shared currency marker of a column's money values, with symbol position. */
export function moneyFormatOf(
  values: unknown[],
): { currency: string; symbolAfter: boolean } | null {
  let bare: { currency: string; symbolAfter: boolean } | null = null;
  for (const v of values) {
    const p = parseMoney(v);
    if (!p) continue;
    // Prefer a marked value: a leading "(5.00)" must not hide the column's "$".
    if (p.currency !== "") return { currency: p.currency, symbolAfter: p.symbolAfter };
    bare ??= { currency: "", symbolAfter: false };
  }
  return bare;
}

/** Format a number as money with the column's symbol and 2 decimals ("-$5.00"). */
export function formatMoneyValue(n: number, currency: string, symbolAfter = false): string {
  const sign = n < 0 ? "-" : "";
  const abs = Math.abs(n).toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (!currency) return `${sign}${abs}`;
  return symbolAfter ? `${sign}${abs}${currency}` : `${sign}${currency}${abs}`;
}

const isBlank = (v: unknown) => v === null || v === undefined || String(v).trim() === "";

export function parseDateValue(value: unknown): number | null {
  if (isBlank(value)) return null;
  const s = String(value).trim();
  if (DATE_ISO.test(s)) {
    const t = Date.parse(s);
    return Number.isNaN(t) ? null : t;
  }
  const m = DATE_SLASH.exec(s);
  if (m) {
    // Day-first interpretation.
    const day = Number(m[1]);
    const month = Number(m[2]);
    const year = Number(m[3]);
    if (month < 1 || month > 12 || day < 1 || day > 31) return null;
    const t = new Date(year, month - 1, day).getTime();
    return Number.isNaN(t) ? null : t;
  }
  return null;
}

export function detectColumnType(values: unknown[]): ColumnType {
  const nonBlank = values.filter((v) => !isBlank(v));
  if (nonBlank.length === 0) return "unknown";

  const allNumbers = nonBlank.every((v) => {
    const s = String(v).trim();
    return s !== "" && !Number.isNaN(Number(s)) && Number.isFinite(Number(s));
  });
  if (allNumbers) {
    const allInts = nonBlank.every((v) => Number.isInteger(Number(String(v).trim())));
    return allInts ? "integer" : "decimal";
  }

  // Money: every non-blank value parses as money AND shares one currency
  // marker. Mixed currencies stay "string" (never misparsed). Plain numbers
  // never reach this branch, so integer/decimal detection is unchanged.
  const parsedMoney = nonBlank.map((v) => parseMoney(v));
  if (parsedMoney.every((p) => p !== null)) {
    // Unmarked "(5.00)" values ("") are compatible with the one marker.
    const currencies = new Set(parsedMoney.map((p) => (p as ParsedMoney).currency));
    currencies.delete("");
    if (currencies.size <= 1) return "currency";
  }

  const allDates = nonBlank.every((v) => parseDateValue(v) !== null);
  if (allDates) return "date";

  const allBooleans = nonBlank.every((v) => BOOLEANS.has(String(v).trim().toLowerCase()));
  if (allBooleans) return "boolean";

  return "string";
}

export function detectColumnTypes(
  rows: Record<string, unknown>[],
  columns: string[],
  sampleSize = 100,
): Record<string, ColumnType> {
  const sample = rows.slice(0, Math.min(rows.length, sampleSize));
  const types: Record<string, ColumnType> = {};
  columns.forEach((col) => {
    types[col] = detectColumnType(sample.map((r) => r[col]));
  });
  return types;
}

const boolRank = (v: unknown): number => {
  const s = String(v).trim().toLowerCase();
  if (s === "true" || s === "yes") return 1;
  return 0;
};

// Comparator for one column given its detected type. Blanks always sort last,
// in both directions. Returns the asc-order comparison; the caller negates for
// desc (except blanks, which the wrapper keeps last).
export function compareByType(type: ColumnType, a: unknown, b: unknown): number {
  switch (type) {
    case "integer":
    case "decimal":
      return Number(String(a).trim()) - Number(String(b).trim());
    case "currency": {
      const ma = parseMoney(a);
      const mb = parseMoney(b);
      if (ma === null && mb === null) {
        return String(a).localeCompare(String(b), undefined, { numeric: true });
      }
      if (ma === null) return 1; // unparseable sorts after parseable
      if (mb === null) return -1;
      return ma.value - mb.value;
    }
    case "date": {
      const da = parseDateValue(a);
      const db = parseDateValue(b);
      if (da === null && db === null) return 0;
      if (da === null) return 1;
      if (db === null) return -1;
      return da - db;
    }
    case "boolean":
      return boolRank(a) - boolRank(b);
    default:
      // Mixed/string: locale compare, numbers within strings handled naturally.
      return String(a).localeCompare(String(b), undefined, { numeric: true });
  }
}

// Sort rows by a column with a known type. Blank cells are forced last
// regardless of direction.
export function sortRowsByType<T extends Record<string, unknown>>(
  rows: T[],
  column: string,
  direction: "asc" | "desc",
  type: ColumnType,
): T[] {
  return [...rows].sort((rowA, rowB) => {
    const a = rowA[column];
    const b = rowB[column];
    const aBlank = isBlank(a);
    const bBlank = isBlank(b);
    if (aBlank && bBlank) return 0;
    if (aBlank) return 1; // blanks last
    if (bBlank) return -1;
    const cmp = compareByType(type, a, b);
    return direction === "asc" ? cmp : -cmp;
  });
}
