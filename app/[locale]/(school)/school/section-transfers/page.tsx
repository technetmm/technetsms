import { getTranslations } from "next-intl/server";
import { requireSchoolAdminAccess } from "@/lib/rbac";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parsePageParam } from "@/lib/pagination";
import { parseTableFilterEnumParam, parseTextParam } from "@/lib/table-filters";
import { TransferStatus } from "@/app/generated/prisma/enums";
import { TransfersTable } from "@/components/transfers/transfers-table";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

export default async function SectionTransfersPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    q?: string;
    status?: string;
  }>;
}) {
  await requireSchoolAdminAccess();
  const params = await searchParams;
  const page = parsePageParam(params.page);
  const q = parseTextParam(params.q);
  const status = parseTableFilterEnumParam(params.status, [
    TransferStatus.PENDING,
    TransferStatus.APPROVED,
    TransferStatus.REJECTED,
    TransferStatus.COMPLETED,
    TransferStatus.CANCELLED,
  ] as const);

  const t = await getTranslations("SchoolEntities.transfers.list");
  const commonT = await getTranslations("Common");

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Button asChild>
            <Link href="/school/section-transfers/create">{t("new")}</Link>
          </Button>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle>{t("filters")}</CardTitle>
        </CardHeader>
        <CardContent>
          <form method="get" className="grid gap-4 md:grid-cols-4">
            <div className="grid gap-2 md:col-span-2">
              <Label htmlFor="q">{commonT("actions")}</Label>
              <Input
                id="q"
                name="q"
                defaultValue={q}
                placeholder="Search student or section..."
              />
            </div>
            <div className="grid gap-2">
              <Label htmlFor="status">Status</Label>
              <NativeSelect
                id="status"
                name="status"
                defaultValue={status ?? ""}
                className="w-full"
              >
                <NativeSelectOption value="">All statuses</NativeSelectOption>
                <NativeSelectOption value="PENDING">Pending</NativeSelectOption>
                <NativeSelectOption value="APPROVED">
                  Approved
                </NativeSelectOption>
                <NativeSelectOption value="COMPLETED">
                  Completed
                </NativeSelectOption>
                <NativeSelectOption value="REJECTED">
                  Rejected
                </NativeSelectOption>
                <NativeSelectOption value="CANCELLED">
                  Cancelled
                </NativeSelectOption>
              </NativeSelect>
            </div>
            <div className="flex items-end gap-2">
              <Button type="submit">{commonT("apply")}</Button>
              <Button asChild type="button" variant="outline">
                <Link href="/school/section-transfers">{commonT("reset")}</Link>
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      <TransfersTable
        page={page}
        filters={{ q, status }}
        searchParams={{
          q: params.q,
          status: params.status,
          page: params.page,
        }}
      />
    </div>
  );
}
