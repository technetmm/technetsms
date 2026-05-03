import { prisma } from "@/lib/prisma/client";
import { requireSchoolAdmin } from "@/lib/permissions";
import { requireTenantId } from "@/lib/tenant";
import { PageHeader } from "@/components/shared/page-header";
import { ClassForm } from "@/components/classes/class-form";
import { createClass } from "@/app/(school)/school/classes/actions";
import { getTranslations } from "next-intl/server";
import { BackButton } from "@/components/shared/back-button";

export default async function CreateClassPage() {
  await requireSchoolAdmin();
  const t = await getTranslations("SchoolEntities.classes");
  const schoolId = await requireTenantId();

  const courses = await prisma.course.findMany({
    where: { schoolId },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("create.title")}
        description={t("create.description")}
        actions={<BackButton variant="outline" />}
      />
      <ClassForm mode="create" action={createClass} courses={courses} />
    </div>
  );
}
