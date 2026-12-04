import { useMemo, useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { useTableContext } from "@/context/TableContext";
import { useToast } from "@/hooks/use-toast";
import { duplicateRowIndexes } from "@/lib/dedupe";

interface DedupeDialogProps {
  onClose: () => void;
}

/**
 * Remove duplicate rows (v1.4.0): pick the columns that define a duplicate
 * (default: all), preview how many rows would be removed, then confirm.
 * The first occurrence of each duplicate group is kept.
 */
export function DedupeDialog({ onClose }: DedupeDialogProps) {
  const { data, columns, removeDuplicateRows } = useTableContext();
  const { toast } = useToast();
  const [selected, setSelected] = useState<Set<string>>(new Set(columns));

  const selectedColumns = useMemo(
    () => columns.filter((c) => selected.has(c)),
    [columns, selected],
  );
  const duplicateCount = useMemo(
    () => duplicateRowIndexes(data, selectedColumns).size,
    [data, selectedColumns],
  );

  const toggle = (column: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(column)) next.delete(column);
      else next.add(column);
      return next;
    });
  };

  const handleRemove = () => {
    const removed = removeDuplicateRows(selectedColumns);
    toast({
      title: "Duplicates removed",
      description:
        removed === 0
          ? "No duplicate rows found on the chosen columns."
          : `Removed ${removed} duplicate row${removed === 1 ? "" : "s"}; kept the first occurrence of each.`,
    });
    onClose();
  };

  return (
    <Dialog open={true} onOpenChange={onClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Remove duplicate rows</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            Rows are duplicates when they are equal on all chosen columns. The first occurrence is
            kept.
          </p>
          <div className="max-h-64 overflow-y-auto space-y-1.5">
            {columns.map((column, index) => (
              <label
                key={column}
                className="flex items-center px-3 py-2 rounded-md border border-border bg-muted/40 cursor-pointer"
              >
                <Checkbox
                  id={`dedupe-${index}`}
                  checked={selected.has(column)}
                  onCheckedChange={() => toggle(column)}
                />
                <span className="ml-3 text-sm font-medium text-foreground max-w-xs truncate">
                  {column}
                </span>
              </label>
            ))}
          </div>
          <p className="text-sm" aria-live="polite">
            {selectedColumns.length === 0
              ? "Choose at least one column."
              : duplicateCount === 0
                ? "No duplicates on the chosen columns."
                : `${duplicateCount} duplicate row${duplicateCount === 1 ? "" : "s"} would be removed.`}
          </p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            Cancel
          </Button>
          <Button onClick={handleRemove} disabled={selectedColumns.length === 0}>
            Remove duplicates
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
