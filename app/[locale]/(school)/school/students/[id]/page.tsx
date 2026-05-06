import Link from "next/link";
import { redirect } from "next/navigation";
import { requireSchoolAdmin } from "@/lib/permissions";
import { getStudentById } from "@/app/(school)/school/students/actions";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  enumLabel,
  GENDER_LABELS,
  STUDENT_STATUS_LABELS,
} from "@/lib/enum-labels";
import { dateFormatter } from "@/lib/formatter";
import { getLocale, getTranslations } from "next-intl/server";
import { BackButton } from "@/components/shared/back-button";

export default async function StudentDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSchoolAdmin();
  const locale = await getLocale();
  const t = await getTranslations("StudentDetail");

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
        title={student.name}
        description={t("title")}
        actions={
          <div className="flex gap-2">
            <BackButton variant="outline" />
            <Button asChild>
              <Link href={`/school/students/${student.id}/edit`}>
                {t("edit")}
              </Link>
            </Button>
          </div>
        }
      />
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("personal.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {t("personal.otherName")}
              </span>
              <span>{student.otherName}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {t("personal.gender")}
              </span>
              <span>{enumLabel(student.gender, GENDER_LABELS)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {t("personal.dateOfBirth")}
              </span>
              <span>
                {student.dob ? dateFormatter(locale).format(student.dob) : "-"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {t("personal.admissionDate")}
              </span>
              <span>
                {student.admissionDate
                  ? dateFormatter(locale).format(student.admissionDate)
                  : "-"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {t("personal.status")}
              </span>
              <Badge
                variant={student.status === "ACTIVE" ? "default" : "outline"}
              >
                {enumLabel(student.status, STUDENT_STATUS_LABELS)}
              </Badge>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("parents.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {t("parents.father")}
              </span>
              <span>{student.fatherName ?? "-"}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {t("parents.mother")}
              </span>
              <span>{student.motherName ?? "-"}</span>
            </div>
          </CardContent>
        </Card>

        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>{t("contact.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-muted-foreground">
                {t("contact.phone")}
              </span>
              <span>{student.phone ?? "-"}</span>
            </div>
            <div>
              <p className="text-muted-foreground">{t("contact.address")}</p>
              <p>{student.address ?? "-"}</p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
