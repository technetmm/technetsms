import {
  getPaginatedTransfers,
  type TransferTableFilters,
} from "@/app/[locale]/(school)/school/section-transfers/actions";
import { TablePagination } from "@/components/shared/table-pagination";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { enumLabel } from "@/lib/enum-labels";
import { getLocale, getTranslations } from "next-intl/server";
import { dateFormatter } from "@/lib/formatter";
import { TransferStatus } from "@/app/generated/prisma/enums";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { DeleteTransferDialog } from "@/components/transfers/delete-transfer-dialog";

const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  [TransferStatus.PENDING]: "Pending",
  [TransferStatus.APPROVED]: "Approved",
  [TransferStatus.REJECTED]: "Rejected",
  [TransferStatus.COMPLETED]: "Completed",
  [TransferStatus.CANCELLED]: "Cancelled",
};

export async function TransfersTable({
  page,
  filters,
  searchParams,
}: {
  page: number;
  filters?: TransferTableFilters;
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const [t, locale] = await Promise.all([
    getTranslations("SchoolEntities.transfers.table"),
    getLocale(),
  ]);
  const rows = await getPaginatedTransfers({ page, filters });

  return (
    <div className="rounded-lg border bg-background">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("columns.id")}</TableHead>
            <TableHead>{t("columns.student")}</TableHead>
            <TableHead>{t("columns.fromSection")}</TableHead>
            <TableHead>{t("columns.toSection")}</TableHead>
            <TableHead>{t("columns.status")}</TableHead>
            <TableHead>{t("columns.effectiveDate")}</TableHead>
            <TableHead className="text-right">{t("columns.actions")}</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.items.map((row) => {
            return (
              <TableRow key={row.id}>
                <TableCell className="font-mono text-xs text-muted-foreground">
                  {row.id.substring(0, 8)}
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-0.5">
                    <span className="font-medium">{row.student.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {row.student.phone}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-0.5">
                    <span>{row.fromSection.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {row.fromSection.class.name}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <div className="flex flex-col gap-0.5">
                    <span>{row.toSection.name}</span>
                    <span className="text-xs text-muted-foreground">
                      {row.toSection.class.name}
                    </span>
                  </div>
                </TableCell>
                <TableCell>
                  <Badge
                    variant={
                      row.status === TransferStatus.APPROVED
                        ? "default"
                        : "outline"
                    }
                    className={
                      row.status === TransferStatus.REJECTED || row.status === TransferStatus.CANCELLED
                        ? "bg-destructive text-destructive-foreground border-transparent hover:bg-destructive"
                        : row.status === TransferStatus.COMPLETED
                        ? "bg-secondary text-secondary-foreground border-transparent hover:bg-secondary/80"
                        : ""
                    }
                  >
                    {enumLabel(row.status, TRANSFER_STATUS_LABELS)}
                  </Badge>
                </TableCell>
                <TableCell>
                  {dateFormatter(locale).format(row.effectiveDate)}
                </TableCell>
                <TableCell className="text-right">
                  <div className="flex items-center justify-end gap-2">
                    <Button variant="ghost" size="sm" asChild>
                      <Link href={`/school/section-transfers/${row.id}`}>
                        {t("actions.view")}
                      </Link>
                    </Button>
                    {(
                      row.status === TransferStatus.PENDING ||
                      row.status === TransferStatus.REJECTED ||
                      row.status === TransferStatus.CANCELLED
                    ) && (
                      <DeleteTransferDialog id={row.id} />
                    )}
                  </div>
                </TableCell>
              </TableRow>
            );
          })}
          {rows.totalCount === 0 ? (
            <TableRow>
              <TableCell
                colSpan={7}
                className="py-10 text-center text-sm text-muted-foreground"
              >
                {t("empty")}
              </TableCell>
            </TableRow>
          ) : null}
        </TableBody>
      </Table>
      <TablePagination
        pagination={rows}
        pathname="/school/section-transfers"
        searchParams={searchParams}
      />
    </div>
  );
}
