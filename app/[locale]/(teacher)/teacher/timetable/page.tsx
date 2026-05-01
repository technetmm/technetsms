import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Calendar, Clock, Users } from "lucide-react";
import { TimetableGrid } from "@/components/shared/TimetableGrid";
import { TeacherAccessFallback } from "@/components/teacher/teacher-access-fallback";
import { requireTeacherAccess } from "@/app/(teacher)/teacher/actions";
import { getLocale, getTranslations } from "next-intl/server";
import { isCurrentTimeInRange } from "@/lib/timezone";
import { cn } from "@/lib/utils";
import { getTimetableSlotBackgroundClass } from "@/lib/timetable-highlight";
import { prisma } from "@/lib/prisma";
import { formatTimetableTimeRange } from "@/lib/formatter";

export default async function TeacherTimetablePage() {
  const [t, scope, locale] = await Promise.all([
    getTranslations("TeacherSite.timetable"),
    requireTeacherAccess(),
    getLocale(),
  ]);

  if (!scope.schoolId || !scope.staffId) {
    return <TeacherAccessFallback />;
  }

  const today = new Date().getDay();
  const todayIndex = today === 0 ? 6 : today - 1; // Convert Sunday=0 to Saturday=6

  const DAYS_OF_WEEK = [
    { key: "MON", label: "Monday" },
    { key: "TUE", label: "Tuesday" },
    { key: "WED", label: "Wednesday" },
    { key: "THU", label: "Thursday" },
    { key: "FRI", label: "Friday" },
    { key: "SAT", label: "Saturday" },
    { key: "SUN", label: "Sunday" },
  ];
  console.log("todayIndex", todayIndex);
  console.log("DAYS_OF_WEEK", DAYS_OF_WEEK);

  const [sectionCount, timetableSlots] = await Promise.all([
    prisma.sectionStaff.count({
      where: {
        staffId: scope.staffId,
        section: { schoolId: scope.schoolId },
      },
    }),
    prisma.timetable.findMany({
      where: { schoolId: scope.schoolId, staffId: scope.staffId },
      orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
      select: {
        id: true,
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        room: true,
        section: {
          select: {
            id: true,
            name: true,
            class: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  const timetables = timetableSlots.map((item) => ({
    id: item.id,
    dayOfWeek: item.dayOfWeek,
    startTime: item.startTime,
    endTime: item.endTime,
    room: item.room,
    section: {
      id: item.section.id,
      name: item.section.name,
      class: { name: item.section.class.name },
    },
    staff: {
      name: scope.staffName || "Teacher",
    },
  }));

  return (
    <div id="teacher-timetable" className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
      </div>

      {/* Weekly Grid View */}
      <TimetableGrid timeZone={scope.timeZone} slots={timetables} />

      {/* Today's Schedule Detail */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Today&apos;s Schedule
          </CardTitle>
        </CardHeader>
        <CardContent>
          {timetables.filter(
            (t) => t.dayOfWeek === DAYS_OF_WEEK[todayIndex]?.key,
          ).length === 0 ? (
            <p className="text-muted-foreground">
              No classes scheduled for today
            </p>
          ) : (
            <div className="space-y-3">
              {timetables
                .filter((t) => t.dayOfWeek === DAYS_OF_WEEK[todayIndex]?.key)
                .sort((a, b) => a.startTime.localeCompare(b.startTime))
                .map((timetable) => {
                  const isCurrent = isCurrentTimeInRange(
                    timetable.startTime,
                    timetable.endTime,
                    scope.timeZone,
                  );

                  return (
                    <div
                      key={timetable.id}
                      className={cn(
                        "flex items-center justify-between p-4 rounded-lg border",
                        isCurrent && getTimetableSlotBackgroundClass("active"),
                      )}
                    >
                      <div className="flex items-center gap-4">
                        <div className="text-center">
                          <div className="text-lg font-medium">
                            {formatTimetableTimeRange(
                              timetable.startTime,
                              timetable.endTime,
                              locale,
                              scope.timeZone,
                            )}
                          </div>
                        </div>
                        <div>
                          <div className="font-medium">
                            {timetable.section.name}
                          </div>
                          <div className="text-sm text-muted-foreground">
                            {timetable.section.class.name}
                          </div>
                          {timetable.room && (
                            <div className="text-sm text-muted-foreground">
                              Room {timetable.room}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {isCurrent && <Badge variant="default">Now</Badge>}
                        <Badge variant="outline">
                          {timetable.section.class.name}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Weekly Summary */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Total Sections
            </CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{sectionCount}</div>
            <p className="text-xs text-muted-foreground">This week</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Today&apos;s Sections
            </CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {
                timetableSlots.filter(
                  (slot) => slot.dayOfWeek === DAYS_OF_WEEK[todayIndex].key,
                ).length
              }
            </div>
            <p className="text-xs text-muted-foreground">Scheduled today</p>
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
              {new Set(timetables.map((t) => t.section.class.name)).size}
            </div>
            <p className="text-xs text-muted-foreground">Different subjects</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
