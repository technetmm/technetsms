"use client";

import Link from "next/link";
import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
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
  originalDate: string;
  replacementDate: string;
  time: string;
  room: string | null;
};

export function ReplacementClassTable({
  rows,
  createHref,
  editBaseHref,
  onDelete,
  pagination,
  searchParams,
}: {
  rows: Row[];
  createHref: string;
  editBaseHref: string;
  onDelete: (
    id: string,
  ) => Promise<{ status: "success" | "error"; message?: string }>;
  pagination?: PaginatedResult<unknown>;
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const [pending, startTransition] = useTransition();
  const router = useRouter();

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <Button asChild>
          <Link href={createHref}>New replacement class</Link>
        </Button>
      </div>
      <div className="rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Section</TableHead>
              <TableHead>Teacher</TableHead>
              <TableHead>Original date</TableHead>
              <TableHead>Replacement date</TableHead>
              <TableHead>Time</TableHead>
              <TableHead>Room</TableHead>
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
                <TableCell>{row.originalDate}</TableCell>
                <TableCell>{row.replacementDate}</TableCell>
                <TableCell>{row.time}</TableCell>
                <TableCell>{row.room || "-"}</TableCell>
                <TableCell className="text-right">
                  <div className="flex justify-end gap-2">
                    <Button asChild size="sm" variant="outline">
                      <Link href={`${editBaseHref}/${row.id}/edit`}>Edit</Link>
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      disabled={pending}
                      onClick={() => {
                        startTransition(async () => {
                          const result = await onDelete(row.id);
                          if (result.status === "error") {
                            toast.error(
                              result.message ??
                              "Unable to delete replacement class.",
                            );
                            return;
                          }
                          toast.success(
                            result.message ?? "Replacement class deleted.",
                          );
                          router.refresh();
                        });
                      }}
                    >
                      Delete
                    </Button>
                  </div>
                </TableCell>
              </TableRow>
            ))}
            {rows.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={7}
                  className="py-10 text-center text-sm text-muted-foreground"
                >
                  No replacement classes found.
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
        {pagination && searchParams && (
          <TablePagination
            pagination={pagination}
            pathname="/school/replacement-classes"
            searchParams={searchParams}
          />
        )}
      </div>
    </div>
  );
}
