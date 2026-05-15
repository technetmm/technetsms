import { prisma } from "@/lib/prisma";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Calendar, Bell, BookOpen, TrendingUp } from "lucide-react";
import { requireTeacherAccess } from "@/app/(teacher)/teacher/actions";
import Link from "next/link";
import { TodayTimetable } from "@/components/shared/today-timetable";
import { dateFormatter } from "@/lib/formatter";
import { getLocale } from "next-intl/server";
import NextClass from "@/components/shared/next-class";
import { createTimetableNowContext } from "@/lib/timetable-highlight";

export default async function TeacherDashboardPage() {
  const scope = await requireTeacherAccess();
  const locale = await getLocale();

  if (!scope.schoolId || !scope.staffId) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Teacher Dashboard</CardTitle>
        </CardHeader>
        <CardContent>
          Your staff profile is not linked yet. Please contact your school
          admin.
        </CardContent>
      </Card>
    );
  }

  const today = new Date();
  const todayContext = createTimetableNowContext(today, scope.timeZone);
  const todayInTeacherTimeZone = new Date(
    today.toLocaleString("en-US", { timeZone: scope.timeZone }),
  );
  const todayDateKey = todayInTeacherTimeZone.toISOString().slice(0, 10);
  const todayDate = new Date(`${todayDateKey}T00:00:00.000Z`);

  const [
    sectionCount,
    monthAttendanceStats,
    todayTimetable,
    todayReplacementClasses,
    notifications,
  ] =
    await Promise.all([
      prisma.sectionStaff.count({
        where: {
          staffId: scope.staffId,
          section: { schoolId: scope.schoolId },
        },
      }),
      prisma.staffAttendance.groupBy({
        by: ["status"],
        where: {
          schoolId: scope.schoolId,
          staffId: scope.staffId,
          date: {
            gte: new Date(today.getFullYear(), today.getMonth(), 1),
            lt: new Date(today.getFullYear(), today.getMonth() + 1, 1),
          },
        },
        _count: true,
      }),
      prisma.timetable.findMany({
        where: {
          schoolId: scope.schoolId,
          staffId: scope.staffId,
          dayOfWeek: todayContext.dayOfWeek,
          cancellations: {
            none: {
              cancelDate: todayDate,
            },
          },
        },
        include: {
          section: {
            include: {
              class: { select: { name: true } },
              enrollments: { select: { student: { select: { name: true } } } },
              staffMappings: {
                select: {
                  staff: { select: { name: true, gender: true } },
                },
              },
            },
          },
        },
        orderBy: { startTime: "asc" },
      }),
      prisma.replacementClass.findMany({
        where: {
          schoolId: scope.schoolId,
          staffId: scope.staffId,
          replacementDate: todayDate,
        },
        select: {
          id: true,
          timetableId: true,
          originalDate: true,
          replacementDate: true,
          startTime: true,
          endTime: true,
          room: true,
          section: {
            include: {
              class: { select: { name: true } },
              enrollments: { select: { student: { select: { name: true } } } },
              staffMappings: {
                select: {
                  staff: { select: { name: true, gender: true } },
                },
              },
            },
          },
        },
        orderBy: { startTime: "asc" },
      }),
      prisma.notification.findMany({
        where: { userId: scope.userId },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
    ]);

  const stats = monthAttendanceStats.reduce(
    (acc, item) => {
      acc[item.status] = item._count;
      return acc;
    },
    {} as Record<string, number>,
  );

  const totalPresent = stats.PRESENT || 0;
  const totalAbsent = stats.ABSENT || 0;
  const totalLate = stats.LATE || 0;
  const totalLeave = stats.LEAVE || 0;
  const totalClasses = totalPresent + totalAbsent + totalLate + totalLeave;
  const attendanceRate =
    totalClasses > 0 ? Math.round((totalPresent / totalClasses) * 100) : 0;
  const todayReplacementSlots = todayReplacementClasses.map((replacement) => ({
    id: `replacement-${replacement.id}`,
    dayOfWeek: todayContext.dayOfWeek,
    startTime: replacement.startTime,
    endTime: replacement.endTime,
    room: replacement.room,
    section: replacement.section,
    isCancelled: false,
    isReplacement: true,
    replacementClassId: replacement.id,
    timetableId: replacement.timetableId,
    originalDate: replacement.originalDate.toISOString().slice(0, 10),
    replacementDate: replacement.replacementDate.toISOString().slice(0, 10),
  }));
  const todayScheduleSlots = [
    ...todayTimetable,
    ...todayReplacementSlots,
  ].sort((a, b) => a.startTime.localeCompare(b.startTime));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Teacher Dashboard</h1>
        <div className="text-sm text-muted-foreground">
          Timezone: {scope.timeZone}
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Assigned Sections
            </CardTitle>
            <BookOpen className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{sectionCount}</div>
            <p className="text-xs text-muted-foreground">Currently teaching</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Attendance Rate
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{attendanceRate}%</div>
            <p className="text-xs text-muted-foreground">
              {totalPresent} present out of {totalClasses} classes
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Today&apos;s Classes
            </CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {todayScheduleSlots.length}
            </div>
            <p className="text-xs text-muted-foreground">Scheduled today</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <TodayTimetable
          timetableSlots={todayScheduleSlots}
          timeZone={scope.timeZone}
        />

        <NextClass
          timetableSlots={todayScheduleSlots}
          timeZone={scope.timeZone}
        />
      </div>

      {notifications.length > 0 ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Bell className="h-5 w-5" />
              Recent Notifications
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {notifications.slice(0, 3).map((notification) => (
                <div
                  key={notification.id}
                  className="rounded-lg border p-3 cursor-pointer hover:bg-muted"
                >
                  <div className="font-medium">{notification.title}</div>
                  <div className="text-sm text-muted-foreground">
                    {notification.message}
                  </div>
                  <div className="mt-1 text-xs text-muted-foreground">
                    {dateFormatter(locale).format(notification.createdAt)}
                  </div>
                </div>
              ))}
              {notifications.length > 3 ? (
                <Link href="/teacher/notifications">
                  <Button variant="outline" className="w-full">
                    View All Notifications
                  </Button>
                </Link>
              ) : null}
            </div>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
