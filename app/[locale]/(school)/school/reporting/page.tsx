import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
  CardFooter,
} from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import { Button } from "@/components/ui/button";

export default async function ReportingPage() {
  const t = await getTranslations("ReportingPage");
  const c = await getTranslations("Common");

  const reports = [
    {
      title: t("reports.staffAttendance.title"),
      description: t("reports.staffAttendance.description"),
      href: "/school/reporting/attendance/staffs",
    },
    {
      title: t("reports.studentAttendance.title"),
      description: t("reports.studentAttendance.description"),
      href: "/school/reporting/attendance/students",
    },
    {
      title: t("reports.studentTimetable.title"),
      description: t("reports.studentTimetable.description"),
      href: "/school/reporting/timetable/students",
    },
    {
      title: t("reports.staffTimetable.title"),
      description: t("reports.staffTimetable.description"),
      href: "/school/reporting/timetable/staffs",
    },
  ];

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <PageHeader title={t("title")} description={t("description")} />

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {reports.map((report) => (
          <Card key={report.href} className="flex flex-col">
            <CardHeader className="flex-1">
              <CardTitle>{report.title}</CardTitle>
              <CardDescription>{report.description}</CardDescription>
            </CardHeader>
            <CardFooter>
              <Button asChild className="w-full">
                <Link href={report.href}>{c("open")}</Link>
              </Button>
            </CardFooter>
          </Card>
        ))}
      </div>
    </div>
  );
}
