import { getTranslations } from "next-intl/server";
import { requireSchoolAdminAccess } from "@/lib/rbac";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { CreateTransferForm } from "@/components/transfers/create-transfer-form";
import { getTransferFormOptions } from "@/app/[locale]/(school)/school/section-transfers/actions";

export default async function NewSectionTransferPage() {
  await requireSchoolAdminAccess();
  const t = await getTranslations("SchoolEntities.transfers.create");
  const options = await getTransferFormOptions();

  return (
    <div className="space-y-6">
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

      <Card className="max-w-2xl">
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
