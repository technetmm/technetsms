import { requireSchoolAdmin } from "@/lib/permissions";
import { PageHeader } from "@/components/shared/page-header";
import { StudentForm } from "@/components/students/student-form";
import { getTranslations } from "next-intl/server";
import { BackButton } from "@/components/shared/back-button";

export default async function CreateStudentPage() {
  await requireSchoolAdmin();
  const t = await getTranslations("SchoolEntities.students");

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("create.title")}
        description={t("create.description")}
        actions={<BackButton variant="outline" />}
      />
      <StudentForm mode="create" />
    </div>
  );
}
