import { requireSchoolAdmin } from "@/lib/permissions";
import { PageHeader } from "@/components/shared/page-header";
import { SubjectForm } from "@/components/subjects/subject-form";
import { createSubject } from "@/app/(school)/school/subjects/actions";
import { getTranslations } from "next-intl/server";
import { BackButton } from "@/components/shared/back-button";

export default async function CreateSubjectPage() {
  await requireSchoolAdmin();
  const t = await getTranslations("SchoolEntities.subjects");

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("create.title")}
        description={t("create.description")}
        actions={<BackButton variant="outline" />}
      />
      <SubjectForm mode="create" action={createSubject} />
    </div>
  );
}
