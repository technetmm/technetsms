import { PageHeader } from "@/components/shared/page-header";
import { ReplacementClassTable } from "@/components/shared/replacement-class-table";
import {
  deleteReplacementClassAsAdmin,
  getReplacementClasses,
} from "@/app/(school)/school/timetable/actions";
import { requireSchoolAdminAccess } from "@/lib";
import { getLocale } from "next-intl/server";
import {
  formatCalendarDate,
  formatTimetableTimeWithTimeZone,
} from "@/lib/formatter";

export default async function SchoolReplacementClassesPage() {
  const school = await requireSchoolAdminAccess();
  const rows = await getReplacementClasses();
  const locale = await getLocale();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Replacement Classes"
        description="Create and manage temporary replacement classes."
      />
      <ReplacementClassTable
        rows={rows.map((row) => ({
          id: row.id,
          timetableId: row.timetableId,
          sectionName: row.section.name,
          className: row.section.class.name,
          staffName: row.staff.name,
          originalDate: formatCalendarDate(
            row.originalDate,
            locale,
            school.timeZone,
            {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            },
          ),
          replacementDate: formatCalendarDate(
            row.replacementDate,
            locale,
            school.timeZone,
            {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            },
          ),
          startTime: formatTimetableTimeWithTimeZone(
            row.startTime,
            locale,
            school.timeZone,
          ),
          endTime: formatTimetableTimeWithTimeZone(
            row.endTime,
            locale,
            school.timeZone,
          ),
          room: row.room,
        }))}
        createHref="/school/replacement-classes/create"
        editBaseHref="/school/replacement-classes"
        onDelete={deleteReplacementClassAsAdmin}
      />
    </div>
  );
}
