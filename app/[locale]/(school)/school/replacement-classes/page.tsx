import { PageHeader } from "@/components/shared/page-header";
import { ClassScheduleFilters } from "@/components/shared/class-schedule-filters";
import { ReplacementClassTable } from "@/components/shared/replacement-class-table";
import {
  deleteReplacementClassAsAdmin,
  getAssignedStaffs,
  getPaginatedReplacementClasses,
} from "@/app/(school)/school/timetable/actions";
import { requireSchoolAdminAccess } from "@/lib/rbac";
import { getLocale } from "next-intl/server";
import { formatCalendarDate, formatTimetableTimeRange } from "@/lib/formatter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  parseDateRangeParams,
  parseTableFilterParam,
  parseTextParam,
} from "@/lib/table-filters";
import { parsePageParam } from "@/lib/pagination";

export default async function SchoolReplacementClassesPage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    q?: string;
    staffId?: string;
    dateFrom?: string;
    dateTo?: string;
  }>;
}) {
  const params = await searchParams;
  const school = await requireSchoolAdminAccess();
  const page = parsePageParam(params.page);
  const q = parseTextParam(params.q);
  const staffId = parseTableFilterParam(params.staffId);
  const { from: replacementDateFrom, to: replacementDateTo } =
    parseDateRangeParams({
      from: params.dateFrom,
      to: params.dateTo,
    });
  const [rows, staff] = await Promise.all([
    getPaginatedReplacementClasses({
      page,
      filters: {
        q,
        staffId,
        replacementDateFrom,
        replacementDateTo,
      },
    }),
    getAssignedStaffs(),
  ]);
  const locale = await getLocale();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Replacement Classes"
        description="Create and manage temporary replacement classes."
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
            resetPath="/school/replacement-classes"
            searchPlaceholder="Search section, class, teacher, room, or remark"
            dateFromLabel="Replacement from"
            dateToLabel="Replacement to"
          />
        </CardContent>
      </Card>
      <ReplacementClassTable
        rows={rows.items.map((row: any) => ({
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
          time: formatTimetableTimeRange(
            row.startTime,
            row.endTime,
            locale,
            school.timeZone,
          ),
          room: row.room,
        }))}
        pagination={rows}
        searchParams={{
          q: params.q,
          staffId: params.staffId,
          dateFrom: params.dateFrom,
          dateTo: params.dateTo,
        }}
        createHref="/school/replacement-classes/create"
        editBaseHref="/school/replacement-classes"
        onDelete={deleteReplacementClassAsAdmin}
      />
    </div>
  );
}
