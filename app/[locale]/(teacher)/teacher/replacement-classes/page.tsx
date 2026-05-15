import { PageHeader } from "@/components/shared/page-header";
import { ReplacementClassTable } from "@/components/shared/replacement-class-table";
import {
  deleteReplacementClassAsTeacher,
  getTeacherReplacementClasses,
  requireTeacherAccess,
} from "@/app/(teacher)/teacher/actions";
import { formatCalendarDate, formatTimetableTimeRange } from "@/lib/formatter";
import { getLocale } from "next-intl/server";

export default async function TeacherReplacementClassesPage() {
  const teacher = await requireTeacherAccess();
  const rows = await getTeacherReplacementClasses();
  const locale = await getLocale();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Replacement Classes"
        description="Create and manage your temporary replacement classes."
      />
      <ReplacementClassTable
        rows={rows.map((row) => ({
          id: row.id,
          timetableId: row.timetableId,
          sectionName: row.section.name,
          className: row.section.class.name,
          staffName:
            row.section.staffMappings[0]?.staff.name ?? "Assigned teacher",
          originalDate: formatCalendarDate(
            row.originalDate,
            locale,
            teacher.timeZone,
            {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            },
          ),
          replacementDate: formatCalendarDate(
            row.replacementDate,
            locale,
            teacher.timeZone,
            {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            },
          ),
          time: formatTimetableTimeRange(
            row.startTime,
            row.endTime,
            locale,
            teacher.timeZone,
          ),
          endTime: row.endTime,
          room: row.room,
        }))}
        createHref="/teacher/replacement-classes/create"
        editBaseHref="/teacher/replacement-classes"
        onDelete={deleteReplacementClassAsTeacher}
      />
    </div>
  );
}
