import { PageHeader } from "@/components/shared/page-header";
import { CancelledClassTable } from "@/components/shared/cancelled-class-table";
import {
  getCancelledClasses,
  undoCancelTimetableClassForDate,
} from "@/app/(school)/school/timetable/actions";
import { formatCalendarDate } from "@/lib/formatter";
import { requireSchoolAdminAccess } from "@/lib";
import { getLocale } from "next-intl/server";

export default async function SchoolCancelledClassesPage() {
  const school = await requireSchoolAdminAccess();
  const rows = await getCancelledClasses();
  const locale = await getLocale();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cancelled Classes"
        description="Review and restore cancelled class occurrences."
      />
      <CancelledClassTable
        rows={rows.map((row) => ({
          id: row.id,
          timetableId: row.timetableId,
          sectionName: row.timetable.section.name,
          className: row.timetable.section.class.name,
          staffName: row.timetable.staff.name,
          cancelDate: formatCalendarDate(
            row.cancelDate,
            locale,
            school.timeZone,
            {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            },
          ),
          time: `${row.timetable.startTime}-${row.timetable.endTime}`,
          room: row.timetable.room,
          reason: row.reason,
          cancelledByName: row.cancelledBy?.name ?? null,
        }))}
        onUndo={undoCancelTimetableClassForDate}
      />
    </div>
  );
}
