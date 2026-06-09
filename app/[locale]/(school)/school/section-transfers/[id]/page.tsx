import { getTranslations, getLocale } from "next-intl/server";
import { notFound } from "next/navigation";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { getTransferDetails } from "@/app/[locale]/(school)/school/section-transfers/actions";
import { TransferStatus } from "@/app/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { ApproveTransferDialog } from "@/components/transfers/approve-transfer-dialog";
import { RejectTransferDialog } from "@/components/transfers/reject-transfer-dialog";
import { dateFormatter, dateFormatterWithTime } from "@/lib/formatter";

export default async function SectionTransferDetailsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const transfer = await getTransferDetails(id);
  
  if (!transfer) {
    notFound();
  }

  const [t, locale] = await Promise.all([
    getTranslations("SchoolEntities.transfers.details"),
    getLocale(),
  ]);

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-4">
          <Button asChild variant="outline" size="icon">
            <Link href="/school/section-transfers">
              <ArrowLeft className="h-4 w-4" />
            </Link>
          </Button>
          <div>
            <h1 className="text-3xl font-bold tracking-tight">{t("title")}</h1>
            <p className="text-muted-foreground">{t("description")}</p>
          </div>
        </div>
        
        {transfer.status === TransferStatus.PENDING && (
          <div className="flex gap-2">
            <RejectTransferDialog id={id} />
            <ApproveTransferDialog id={id} />
          </div>
        )}
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>Transfer Information</CardTitle>
            <CardDescription>Details about the requested transfer.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <div className="text-sm font-medium text-muted-foreground">Transfer ID</div>
                  <div className="font-mono text-sm">{id}</div>
                </div>
                <div>
                  <div className="text-sm font-medium text-muted-foreground">Status</div>
                  <div className="mt-1">
                    <Badge
                      variant={
                        transfer.status === TransferStatus.APPROVED
                          ? "default"
                          : "outline"
                      }
                      className={
                        transfer.status === TransferStatus.REJECTED || transfer.status === TransferStatus.CANCELLED
                          ? "bg-destructive text-destructive-foreground border-transparent hover:bg-destructive"
                          : transfer.status === TransferStatus.COMPLETED
                          ? "bg-secondary text-secondary-foreground border-transparent hover:bg-secondary/80"
                          : ""
                      }
                    >
                      {transfer.status}
                    </Badge>
                  </div>
                </div>
                <div>
                  <div className="text-sm font-medium text-muted-foreground">{t("info.student")}</div>
                  <div>
                    <Link href={`/school/students/${transfer.studentId}`} className="hover:underline text-primary">
                      {transfer.student.name}
                    </Link>
                  </div>
                </div>
                <div>
                  <div className="text-sm font-medium text-muted-foreground">{t("info.effectiveDate")}</div>
                  <div>{dateFormatter(locale).format(transfer.effectiveDate)}</div>
                </div>
                <div>
                  <div className="text-sm font-medium text-muted-foreground">{t("info.fromSection")}</div>
                  <div>{transfer.fromSection.class.name} • {transfer.fromSection.name}</div>
                </div>
                <div>
                  <div className="text-sm font-medium text-muted-foreground">{t("info.toSection")}</div>
                  <div>{transfer.toSection.class.name} • {transfer.toSection.name}</div>
                </div>
                {transfer.reason && (
                  <div className="col-span-2">
                    <div className="text-sm font-medium text-muted-foreground">{t("info.reason")}</div>
                    <div className="whitespace-pre-wrap rounded-md bg-muted p-3 mt-1 text-sm">{transfer.reason}</div>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Audit Log</CardTitle>
            <CardDescription>History of this transfer request.</CardDescription>
          </CardHeader>
          <CardContent>
            <div className="space-y-6">
              <div className="relative pl-6 before:absolute before:left-[11px] before:top-2 before:bottom-2 before:w-px before:bg-border">
                
                {/* Created Event */}
                <div className="relative mb-6">
                  <div className="absolute -left-[18px] top-1 h-3 w-3 rounded-full border-2 border-primary bg-primary" />
                  <div className="flex flex-col gap-1">
                    <div className="font-medium text-sm">Requested by {transfer.createdBy?.name}</div>
                    <div className="text-xs text-muted-foreground">{dateFormatterWithTime(locale).format(transfer.createdAt)}</div>
                  </div>
                </div>

                {/* Approved/Rejected Event */}
                {transfer.status !== TransferStatus.PENDING && (
                  <div className="relative mb-6">
                    <div className={`absolute -left-[18px] top-1 h-3 w-3 rounded-full border-2 bg-primary ${transfer.status === TransferStatus.APPROVED || transfer.status === TransferStatus.COMPLETED ? 'border-primary' : 'border-destructive'}`} />
                    <div className="flex flex-col gap-1">
                      <div className="font-medium text-sm">
                        {transfer.status === TransferStatus.APPROVED || transfer.status === TransferStatus.COMPLETED ? 'Approved' : 'Rejected'} by {transfer.approvedBy?.name}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {dateFormatterWithTime(locale).format(transfer.updatedAt)}
                      </div>
                      {transfer.notes && (
                        <div className="whitespace-pre-wrap rounded-md bg-muted p-2 mt-1 text-xs">{transfer.notes}</div>
                      )}
                    </div>
                  </div>
                )}

                {/* Executed Event */}
                {transfer.status === TransferStatus.COMPLETED && (
                  <div className="relative">
                    <div className="absolute -left-[18px] top-1 h-3 w-3 rounded-full border-2 border-primary bg-primary" />
                    <div className="flex flex-col gap-1">
                      <div className="font-medium text-sm">Executed automatically</div>
                      <div className="text-xs text-muted-foreground">Student was successfully moved to new section</div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
