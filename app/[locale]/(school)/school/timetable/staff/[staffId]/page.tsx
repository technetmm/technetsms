import Link from "next/link";
import { redirect } from "next/navigation";
import { DayOfWeek } from "@/app/generated/prisma/enums";
import {
  exportStaffTimetableToExcel,
  exportStaffTimetableToPdf,
  getReplacementClasses,
  getTimetable,
} from "@/app/(school)/school/timetable/actions";
import { TimetableFilters } from "@/components/timetable/timetable-filters";
import { TimetableTable } from "@/components/timetable/timetable-table";
import { DragDropWeekTimetable } from "@/components/timetable/drag-drop-week";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { parsePageParam } from "@/lib/pagination";
import { prisma } from "@/lib/prisma";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { parseTableFilterEnumParam, parseTextParam } from "@/lib/table-filters";
import { getTranslations } from "next-intl/server";
import { normalizeTimeZone, resolveEffectiveTimeZone } from "@/lib/time-zone";
import { APP_TIME_ZONE, getAppStartOfDayUtc } from "@/lib/app-time";
import { BackButton } from "@/components/shared/back-button";
import { TimetableExportMenu } from "@/components/shared/timetable-export-menu";
import { JS_DAY_TO_TIMETABLE_DAY } from "@/lib/timetable-highlight";

export default async function StaffWeeklyTimetablePage({
  params,
  searchParams,
}: {
  params: Promise<{ staffId: string }>;
  searchParams: Promise<{
    page?: string;
    q?: string;
    dayOfWeek?: string;
    timeZone?: string;
  }>;
}) {
  const sessionUser = await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const { staffId } = await params;
  const query = await searchParams;

  if (!staffId) {
    redirect("/school/timetable");
  }

  const page = parsePageParam(query.page);
  const q = parseTextParam(query.q);
  const dayOfWeek = parseTableFilterEnumParam(query.dayOfWeek, [
    DayOfWeek.MON,
    DayOfWeek.TUE,
    DayOfWeek.WED,
    DayOfWeek.THU,
    DayOfWeek.FRI,
    DayOfWeek.SAT,
    DayOfWeek.SUN,
  ] as const);

  const today = getAppStartOfDayUtc();
  const [t, staff, slots, viewer, replacementClasses] = await Promise.all([
    getTranslations("SchoolEntities.timetable.list"),
    prisma.staff.findFirst({
      where: { id: staffId, schoolId },
      select: { id: true, name: true },
    }),
    getTimetable({ staffId }),
    prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { timeZone: true },
    }),
    getReplacementClasses({ staffId, replacementDateFrom: today }),
  ]);
  const viewerTimeZone = resolveEffectiveTimeZone(viewer?.timeZone);
  const selectedTimeZone = normalizeTimeZone(query.timeZone) ?? viewerTimeZone;
  const mappedSlots = slots.map(({ cancellations, ...slot }) => ({
    ...slot,
    isCancelled: cancellations.length > 0,
  }));
  const mappedReplacementSlots = replacementClasses.map((replacement) => ({
    id: `replacement-${replacement.id}`,
    dayOfWeek:
      JS_DAY_TO_TIMETABLE_DAY[replacement.replacementDate.getUTCDay()] ?? "MON",
    startTime: replacement.startTime,
    endTime: replacement.endTime,
    staff: replacement.staff,
    section: replacement.section,
    isCancelled: false,
    isReplacement: true,
    replacementClassId: replacement.id,
    timetableId: replacement.timetableId,
    originalDate: replacement.originalDate.toISOString().slice(0, 10),
    replacementDate: replacement.replacementDate.toISOString().slice(0, 10),
    room: replacement.room,
    remark: replacement.remark,
  }));
  const allSlots = [...mappedSlots, ...mappedReplacementSlots];

  if (!staff) {
    redirect("/school/timetable");
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("staffWeekly.title", { staff: staff.name })}
        description={t("staffWeekly.description", { staff: staff.name })}
        actions={
          <div className="flex gap-2">
            <BackButton variant="outline" />
            <TimetableExportMenu
              exportExcel={exportStaffTimetableToExcel.bind(null, staff.id)}
              exportPdf={exportStaffTimetableToPdf.bind(null, staff.id)}
              timeZone={selectedTimeZone}
            />

            <Button asChild>
              <Link href="/school/timetable/create">{t("new")}</Link>
            </Button>
          </div>
        }
      />
      <DragDropWeekTimetable
        slots={allSlots}
        returnTo={`/school/timetable/staff/${staff.id}`}
        timeZone={selectedTimeZone}
        sourceTimeZone={APP_TIME_ZONE}
      />
      <Card>
        <CardHeader>
          <CardTitle>{t("filters")}</CardTitle>
        </CardHeader>
        <CardContent>
          <TimetableFilters
            q={q}
            dayOfWeek={dayOfWeek}
            resetPath={`/school/timetable/staff/${staff.id}`}
            timeZone={selectedTimeZone}
          />
        </CardContent>
      </Card>
      <TimetableTable
        page={page}
        filters={{ q, dayOfWeek, staffId: staff.id }}
        pathname={`/school/timetable/staff/${staff.id}`}
        timeZone={selectedTimeZone}
        searchParams={{
          q: query.q,
          dayOfWeek: query.dayOfWeek,
          page: query.page,
          timeZone: query.timeZone,
        }}
      />
    </div>
  );
}
