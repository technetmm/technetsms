import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Calendar, Clock, Users } from "lucide-react";
import {
  TimetableGrid,
  TimetableSlot,
} from "@/components/shared/TimetableGrid";
import { TeacherAccessFallback } from "@/components/teacher/teacher-access-fallback";
import {
  exportTeacherTimetableToExcel,
  exportTeacherTimetableToPdf,
  getTeacherReplacementClasses,
  requireTeacherAccess,
} from "@/app/(teacher)/teacher/actions";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { TodaySchedule } from "@/components/shared/today-schedule";
import {
  createTimetableNowContext,
  JS_DAY_TO_TIMETABLE_DAY,
} from "@/lib/timetable-highlight";
import { TimetableExportMenu } from "@/components/shared/timetable-export-menu";
import { activeTimetableWhereForDate } from "@/lib/timetable-effective";
import { normalizeTimeZone } from "@/lib/time-zone";

export default async function TeacherTimetablePage({
  searchParams,
}: {
  searchParams: Promise<{ timeZone?: string }>;
}) {
  const [t, scope] = await Promise.all([
    getTranslations("TeacherSite.timetable"),
    requireTeacherAccess(),
  ]);
  const params = await searchParams;

  if (!scope.schoolId || !scope.staffId) {
    return <TeacherAccessFallback />;
  }

  const selectedTimeZone = normalizeTimeZone(params.timeZone) ?? scope.timeZone;
  const todayContext = createTimetableNowContext(new Date(), selectedTimeZone);
  const todayInTeacherTimeZone = new Date(
    new Date().toLocaleString("en-US", { timeZone: selectedTimeZone }),
  );
  const todayDateKey = todayInTeacherTimeZone.toISOString().slice(0, 10);
  const todayDate = new Date(`${todayDateKey}T00:00:00.000Z`);

  const [timetableSlots, replacementClasses, pendingRequests] =
    await Promise.all([
      prisma.timetable.findMany({
        where: {
          schoolId: scope.schoolId,
          staffId: scope.staffId,
          ...activeTimetableWhereForDate(todayDate),
        },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
        select: {
          id: true,
          dayOfWeek: true,
          startTime: true,
          endTime: true,
          room: true,
          section: {
            include: {
              class: { select: { name: true } },
              enrollments: {
                select: {
                  student: { select: { name: true, id: true, gender: true } },
                },
              },
              staffMappings: {
                include: {
                  staff: { select: { name: true, gender: true } },
                },
              },
            },
          },
          cancellations: {
            where: {
              cancelDate: {
                gte: todayDate,
              },
            },
            select: {
              id: true,
              cancelDate: true,
            },
          },
        },
      }),
      getTeacherReplacementClasses({ replacementDateFrom: todayDate }),
      prisma.classActionRequest.findMany({
        where: {
          requestedByUserId: scope.userId,
          status: "PENDING",
          schoolId: scope.schoolId,
        },
        select: { timetableId: true, replacementClassId: true },
      }),
    ]);

  const pendingTimetableIds = new Set(
    pendingRequests.map((r) => r.timetableId),
  );
  const pendingReplacementIds = new Set(
    pendingRequests
      .filter((r) => r.replacementClassId)
      .map((r) => r.replacementClassId),
  );

  const timetables = timetableSlots.map(({ cancellations, ...slot }) => ({
    ...slot,
    isCancelled: cancellations.length > 0,
    hasPendingRequest: pendingTimetableIds.has(slot.id),
  }));
  const replacementSlots = replacementClasses.map((replacement) => ({
    id: `replacement-${replacement.id}`,
    dayOfWeek:
      JS_DAY_TO_TIMETABLE_DAY[replacement.replacementDate.getUTCDay()] ?? "MON",
    startTime: replacement.startTime,
    endTime: replacement.endTime,
    room: replacement.room,
    section: replacement.section,
    isCancelled: false,
    isReplacement: true,
    replacementClassId: replacement.id,
    originalDate: replacement.originalDate.toISOString().slice(0, 10),
    replacementDate: replacement.replacementDate.toISOString().slice(0, 10),
    timetableId: replacement.timetableId,
    remark: replacement.remark,
    hasPendingRequest: pendingReplacementIds.has(replacement.id),
  }));
  const allSlots = [...timetables, ...replacementSlots];
  const todayScheduleSlots = allSlots
    .filter(
      (t) =>
        t.dayOfWeek === todayContext.dayOfWeek &&
        !t.isCancelled &&
        (!("isReplacement" in t && t.isReplacement) ||
          t.replacementDate === todayDateKey),
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  return (
    <div id="teacher-timetable" className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <TimetableExportMenu
          exportExcel={exportTeacherTimetableToExcel}
          exportPdf={exportTeacherTimetableToPdf}
          timeZone={selectedTimeZone}
        />
      </div>

      {/* Weekly Grid View */}
      <TimetableGrid
        timeZone={selectedTimeZone}
        slots={allSlots as unknown as TimetableSlot[]}
        viewBy={"teacher"}
      />

      {/* Today's Schedule Detail */}
      <TodaySchedule
        timetableSlots={todayScheduleSlots as unknown as TimetableSlot[]}
        timeZone={selectedTimeZone}
      />

      {/* Weekly Summary */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Classes</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{allSlots.length}</div>
            <p className="text-xs text-muted-foreground">This week</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Active Courses
            </CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {new Set(allSlots.map((slot) => slot.section.class.name)).size}
            </div>
            <p className="text-xs text-muted-foreground">Different subjects</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Today&apos;s Classes
            </CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {todayScheduleSlots.length}
            </div>
            <p className="text-xs text-muted-foreground">Scheduled today</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
