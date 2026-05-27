"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { RotateCcwIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TablePagination } from "@/components/shared/table-pagination";
import type { PaginatedResult } from "@/lib/pagination";

type Row = {
  id: string;
  timetableId: string;
  sectionName: string;
  className: string;
  staffName: string;
  cancelDate: string;
  cancelDateLabel: string;
  time: string;
  room: string | null;
  reason: string | null;
  cancelledByName: string | null;
};

export function CancelledClassTable({
  rows,
  onUndo,
  pagination,
  searchParams,
}: {
  rows: Row[];
  onUndo: (input: {
    timetableId: string;
    cancelDate: string;
  }) => Promise<{ status: "success" | "error"; message?: string }>;
  pagination?: PaginatedResult<unknown>;
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [selected, setSelected] = useState<Row | null>(null);

  return (
    <div className="rounded-lg border bg-background">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Section</TableHead>
            <TableHead>Teacher</TableHead>
            <TableHead>Cancelled date</TableHead>
            <TableHead>Time</TableHead>
            <TableHead>Room</TableHead>
            <TableHead>Reason</TableHead>
            <TableHead>Cancelled by</TableHead>
            <TableHead className="text-right">Actions</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row.id}>
              <TableCell>
                <div className="font-medium">{row.sectionName}</div>
                <div className="text-xs text-muted-foreground">
                  {row.className}
                </div>
              </TableCell>
              <TableCell>{row.staffName}</TableCell>
              <TableCell>{row.cancelDateLabel}</TableCell>
              <TableCell>{row.time}</TableCell>
              <TableCell>{row.room || "-"}</TableCell>
              <TableCell className="max-w-60 truncate">
                <span title={row.reason ?? ""}>{row.reason || "-"}</span>
              </TableCell>
              <TableCell>{row.cancelledByName || "-"}</TableCell>
              <TableCell className="text-right">
                <Button
                  size="sm"
                  variant="outline"
                  disabled={pending}
                  onClick={() => setSelected(row)}
                >
                  <RotateCcwIcon />
                  Undo
                </Button>
              </TableCell>
            </TableRow>
          ))}
          {rows.length === 0 ? (
            <TableRow>
              <TableCell
                colSpan={8}
                className="py-10 text-center text-sm text-muted-foreground"
              >
                No cancelled classes found.
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
      {pagination && searchParams && (
        <TablePagination
          pagination={pagination}
          pathname="/school/cancelled-classes"
          searchParams={searchParams}
        />
      )}

      <AlertDialog
        open={selected !== null}
        onOpenChange={(open) => {
          if (!open) setSelected(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Undo class cancellation</AlertDialogTitle>
            <AlertDialogDescription>
              This will restore the selected class occurrence and remove the
              auto-marked leave attendance records.
            </AlertDialogDescription>
          </AlertDialogHeader>
          {selected ? (
            <div className="rounded-md border bg-muted/40 p-3 text-sm">
              <div className="font-medium">
                {selected.sectionName} ({selected.className})
              </div>
              <div className="text-muted-foreground">
                {selected.cancelDateLabel} at {selected.time}
              </div>
            </div>
          ) : null}
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={pending || !selected}
              onClick={(event) => {
                event.preventDefault();
                if (!selected) return;
                startTransition(async () => {
                  const result = await onUndo({
                    timetableId: selected.timetableId,
                    cancelDate: selected.cancelDate,
                  });
                  if (result.status === "error") {
                    toast.error(
                      result.message ?? "Unable to undo class cancellation.",
                    );
                    return;
                  }
                  toast.success(
                    result.message ?? "Class cancellation removed.",
                  );
                  setSelected(null);
                  router.refresh();
                });
              }}
            >
              {pending ? "Restoring..." : "Restore class"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
