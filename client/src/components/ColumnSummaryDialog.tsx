import { useMemo } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { useTableContext } from "@/context/TableContext";
import { computeAllColumnStats, type ColumnStats } from "@/lib/columnStats";

interface ColumnSummaryDialogProps {
  onClose: () => void;
}

// Stat values are short (numbers, money, ISO dates): keep each on one line.
const statCell = "px-2 py-1.5 font-mono text-xs whitespace-nowrap";

/** One column's stats as a wrapping card, used below the sm breakpoint. */
function SummaryCard({ s }: { s: ColumnStats }) {
  const rows: [string, string][] = [
    ["Type", s.type],
    ["Filled", String(s.count)],
    ["Empty", String(s.empty)],
    ["Distinct", String(s.distinct)],
    ["Min", s.min ?? "—"],
    ["Max", s.max ?? "—"],
    ["Mean", s.mean ?? "—"],
    ["Median", s.median ?? "—"],
  ];
  return (
    <div className="rounded-md border border-border p-2 text-sm">
      <div className="font-medium truncate" title={s.column}>
        {s.column}
      </div>
      <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-mono [overflow-wrap:anywhere]">{v}</dd>
          </div>
        ))}
        <dt className="text-muted-foreground">Top values</dt>
        <dd className="font-mono min-w-0">
          {s.top.length === 0 ? (
            "—"
          ) : (
            <ul>
              {s.top.map((t) => (
                <li key={t.value} className="truncate" title={`${t.value} (${t.count})`}>
                  {t.value} ({t.count})
                </li>
              ))}
            </ul>
          )}
        </dd>
      </dl>
    </div>
  );
}

/**
 * Column summary panel (v1.4.0): type, count, empty, distinct and
 * min/max/mean/median per column, plus the most frequent values.
 * Computed from the full loaded data (not just the filtered view).
 * v1.5.0: below the sm breakpoint the table becomes wrapping cards, so at
 * 390 px nothing scrolls sideways (dialog scrollWidth <= clientWidth).
 */
export function ColumnSummaryDialog({ onClose }: ColumnSummaryDialogProps) {
  const { data, columns, columnTypes } = useTableContext();

  const stats = useMemo(
    () => computeAllColumnStats(data, columns, columnTypes),
    [data, columns, columnTypes],
  );

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-2xl lg:max-w-5xl max-h-[85vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Column summary</DialogTitle>
        </DialogHeader>
        {/* Small screens: wrapping cards — no horizontal scroll. */}
        <div className="sm:hidden space-y-2">
          {stats.map((s) => (
            <SummaryCard key={s.column} s={s} />
          ))}
        </div>
        {/* sm and up: the table, horizontally scrollable only when the
            viewport is wide enough to need it. */}
        <div className="hidden sm:block overflow-x-auto">
          <table className="min-w-full divide-y divide-border text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wider text-muted-foreground">
                <th className="px-2 py-1.5">Column</th>
                <th className="px-2 py-1.5">Type</th>
                <th className="px-2 py-1.5 text-right">Filled</th>
                <th className="px-2 py-1.5 text-right">Empty</th>
                <th className="px-2 py-1.5 text-right">Distinct</th>
                <th className="px-2 py-1.5">Min</th>
                <th className="px-2 py-1.5">Max</th>
                <th className="px-2 py-1.5">Mean</th>
                <th className="px-2 py-1.5">Median</th>
                <th className="px-2 py-1.5 min-w-56">Top values</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {stats.map((s) => (
                <tr key={s.column}>
                  <td className="px-2 py-1.5 font-medium max-w-40 truncate" title={s.column}>
                    {s.column}
                  </td>
                  <td className="px-2 py-1.5 text-muted-foreground">{s.type}</td>
                  <td className="px-2 py-1.5 text-right">{s.count}</td>
                  <td className="px-2 py-1.5 text-right">{s.empty}</td>
                  <td className="px-2 py-1.5 text-right">{s.distinct}</td>
                  <td className={statCell}>{s.min ?? "—"}</td>
                  <td className={statCell}>{s.max ?? "—"}</td>
                  <td className={statCell}>{s.mean ?? "—"}</td>
                  <td className={statCell}>{s.median ?? "—"}</td>
                  <td className="px-2 py-1.5 min-w-56 max-w-72 text-xs text-muted-foreground">
                    {s.top.length === 0 ? (
                      "—"
                    ) : (
                      // One value per line; long values are cut, full text on hover.
                      <ul>
                        {s.top.map((t) => (
                          <li key={t.value} className="truncate" title={`${t.value} (${t.count})`}>
                            {t.value} ({t.count})
                          </li>
                        ))}
                      </ul>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
