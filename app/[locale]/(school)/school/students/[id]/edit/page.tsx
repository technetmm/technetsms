import { redirect } from "next/navigation";
import { requireSchoolAdmin } from "@/lib/permissions";
import { getStudentById } from "@/app/(school)/school/students/actions";
import { PageHeader } from "@/components/shared/page-header";
import { StudentForm } from "@/components/students/student-form";
import { getTranslations } from "next-intl/server";
import { BackButton } from "@/components/shared/back-button";

function toDateInput(value: Date | null) {
  if (!value) return "";
  return value.toISOString().slice(0, 10);
}

export default async function EditStudentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSchoolAdmin();
  const t = await getTranslations("SchoolEntities.students");

  const { id } = await params;

  if (!id) {
    redirect("/school/students");
  }

  const student = await getStudentById(id);
  if (!student) {
    redirect("/school/students");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("edit.title")}
        description={t("edit.description")}
        actions={<BackButton variant="outline" />}
      />
      <StudentForm
        mode="edit"
        initialData={{
          id: student.id,
          name: student.name,
          otherName: student.otherName,
          gender: student.gender,
          dob: toDateInput(student.dob),
          admissionDate: toDateInput(student.admissionDate),
          fatherName: student.fatherName,
          motherName: student.motherName,
          phone: student.phone,
          address: student.address,
          status: student.status,
          email: student.user?.email ?? "",
          hasLinkedAccount: Boolean(student.user?.id),
        }}
      />
    </div>
  );
}
