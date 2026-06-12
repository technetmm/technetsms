import { getTranslations } from "next-intl/server";
import { requireSchoolAdminAccess } from "@/lib/rbac";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { CreateTransferForm } from "@/components/transfers/create-transfer-form";
import { getTransferFormOptions } from "@/app/[locale]/(school)/school/section-transfers/actions";
import { BackButton } from "@/components/shared/back-button";
import { PageHeader } from "@/components/shared/page-header";

export default async function NewSectionTransferPage() {
  await requireSchoolAdminAccess();
  const t = await getTranslations("SchoolEntities.transfers.create");
  const options = await getTransferFormOptions();

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={<BackButton variant="outline" />}
      />

      <Card>
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
          <CardDescription>{t("description")}</CardDescription>
        </CardHeader>
        <CardContent>
          <CreateTransferForm options={options} />
        </CardContent>
      </Card>
    </div>
  );
}
