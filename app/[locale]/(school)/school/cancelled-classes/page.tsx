import { PageHeader } from "@/components/shared/page-header";
import { CancelledClassTable } from "@/components/shared/cancelled-class-table";
import { ClassScheduleFilters } from "@/components/shared/class-schedule-filters";
import {
  getCancelledClasses,
  getAssignedStaffs,
  undoCancelTimetableClassForDate,
} from "@/app/(school)/school/timetable/actions";
import { formatCalendarDate, formatTimetableTimeRange } from "@/lib/formatter";
import { requireSchoolAdminAccess } from "@/lib";
import { getLocale } from "next-intl/server";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  parseDateRangeParams,
  parseTableFilterParam,
  parseTextParam,
} from "@/lib/table-filters";

export default async function SchoolCancelledClassesPage({
  searchParams,
}: {
  searchParams: Promise<{
    q?: string;
    staffId?: string;
    dateFrom?: string;
    dateTo?: string;
  }>;
}) {
  const params = await searchParams;
  const school = await requireSchoolAdminAccess();
  const q = parseTextParam(params.q);
  const staffId = parseTableFilterParam(params.staffId);
  const { from: cancelDateFrom, to: cancelDateTo } = parseDateRangeParams({
    from: params.dateFrom,
    to: params.dateTo,
  });
  const [rows, staff] = await Promise.all([
    getCancelledClasses({ q, staffId, cancelDateFrom, cancelDateTo }),
    getAssignedStaffs(),
  ]);
  const locale = await getLocale();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Cancelled Classes"
        description="Review and restore cancelled class occurrences."
      />
      <Card>
        <CardHeader>
          <CardTitle>Filters</CardTitle>
        </CardHeader>
        <CardContent>
          <ClassScheduleFilters
            q={q}
            staffId={staffId}
            dateFrom={params.dateFrom}
            dateTo={params.dateTo}
            staff={staff}
            resetPath="/school/cancelled-classes"
            searchPlaceholder="Search section, class, teacher, room, or reason"
            dateFromLabel="Cancelled from"
            dateToLabel="Cancelled to"
          />
        </CardContent>
      </Card>
      <CancelledClassTable
        rows={rows.map((row) => ({
          id: row.id,
          timetableId: row.timetableId,
          sectionName: row.timetable.section.name,
          className: row.timetable.section.class.name,
          staffName: row.timetable.staff.name,
          cancelDate: row.cancelDate.toISOString().slice(0, 10),
          cancelDateLabel: formatCalendarDate(
            row.cancelDate,
            locale,
            school.timeZone,
            {
              day: "2-digit",
              month: "2-digit",
              year: "numeric",
            },
          ),
          time: formatTimetableTimeRange(
            row.timetable.startTime,
            row.timetable.endTime,
            locale,
            school.timeZone,
          ),
          room: row.timetable.room,
          reason: row.reason,
          cancelledByName: row.cancelledBy?.name ?? null,
        }))}
        onUndo={undoCancelTimetableClassForDate}
      />
    </div>
  );
}
