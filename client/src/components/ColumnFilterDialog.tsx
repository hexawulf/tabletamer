import { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useTableContext } from "@/context/TableContext";
import { isFilterActive, type ColumnFilter, type ColumnFilterOp } from "@/lib/columnFilters";

interface ColumnFilterDialogProps {
  column: string;
  onClose: () => void;
}

const OP_LABELS: { op: ColumnFilterOp; label: string }[] = [
  { op: "contains", label: "contains" },
  { op: "equals", label: "equals" },
  { op: "range", label: "between (min / max)" },
  { op: "empty", label: "is empty" },
  { op: "nonempty", label: "is not empty" },
];

export function ColumnFilterDialog({ column, onClose }: ColumnFilterDialogProps) {
  const { columnFilters, setColumnFilter, columnTypes } = useTableContext();
  const existing = columnFilters[column];
  const type = columnTypes[column] ?? "string";

  const [op, setOp] = useState<ColumnFilterOp>(existing?.op ?? "contains");
  const [value, setValue] = useState(
    existing?.op === "contains" || existing?.op === "equals" ? (existing.value ?? "") : "",
  );
  const [from, setFrom] = useState(existing?.op === "range" ? (existing.from ?? "") : "");
  const [to, setTo] = useState(existing?.op === "range" ? (existing.to ?? "") : "");

  const rangeHint =
    type === "date"
      ? "Dates as YYYY-MM-DD (or DD/MM/YYYY)"
      : type === "currency"
        ? "Money values, e.g. 10 and 99.50 (a $ sign is optional)"
        : type === "integer" || type === "decimal"
          ? "Numbers, e.g. 10 and 99.5"
          : "Text compare";

  const buildFilter = (): ColumnFilter | null => {
    if (op === "empty" || op === "nonempty") return { op };
    if (op === "range") {
      const f: ColumnFilter = { op: "range", from, to };
      return isFilterActive(f) ? f : null;
    }
    const f: ColumnFilter = { op, value };
    return isFilterActive(f) ? f : null;
  };

  const handleSave = () => {
    setColumnFilter(column, buildFilter());
    onClose();
  };

  const handleClear = () => {
    setColumnFilter(column, null);
    onClose();
  };

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Filter: {column}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <Select value={op} onValueChange={(v) => setOp(v as ColumnFilterOp)}>
            <SelectTrigger className="w-full" aria-label={`Filter operator for ${column}`}>
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {OP_LABELS.map(({ op: o, label }) => (
                <SelectItem key={o} value={o}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>

          {(op === "contains" || op === "equals") && (
            <Input
              aria-label={`Filter value for ${column}`}
              placeholder={op === "equals" ? "Exact value..." : "Text to find..."}
              value={value}
              onChange={(e) => setValue(e.target.value)}
            />
          )}

          {op === "range" && (
            <div className="flex items-center gap-2">
              <Input
                aria-label={`Minimum for ${column}`}
                placeholder="min (blank = none)"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
              />
              <span className="text-muted-foreground text-sm">to</span>
              <Input
                aria-label={`Maximum for ${column}`}
                placeholder="max (blank = none)"
                value={to}
                onChange={(e) => setTo(e.target.value)}
              />
            </div>
          )}

          {op === "range" && <p className="text-xs text-muted-foreground">{rangeHint}</p>}

          <p className="text-xs text-muted-foreground">
            Filters combine with the search box: a row must match both.
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={handleClear} disabled={!existing}>
            Clear filter
          </Button>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleSave}>Apply</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
