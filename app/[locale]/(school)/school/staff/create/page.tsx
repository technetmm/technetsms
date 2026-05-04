import { requireSchoolAdmin } from "@/lib/permissions";
import { PageHeader } from "@/components/shared/page-header";
import { StaffForm } from "@/components/staff/staff-form";
import { getTranslations } from "next-intl/server";
import { BackButton } from "@/components/shared/back-button";

export default async function CreateStaffPage() {
  await requireSchoolAdmin();
  const t = await getTranslations("SchoolEntities.staff");

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("create.title")}
        description={t("create.description")}
        actions={<BackButton variant="outline" />}
      />
      <StaffForm />
    </div>
  );
}
