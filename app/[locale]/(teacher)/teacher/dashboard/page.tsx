import { prisma } from "@/lib/prisma/client";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar, Clock, Bell, BookOpen, TrendingUp } from "lucide-react";
import { requireTeacherAccess } from "@/app/(teacher)/teacher/actions";
import { formatDate, formatTime, isCurrentTimeInRange } from "@/lib/timezone";
import Link from "next/link";
import { cn } from "@/lib/utils";
import { getTimetableSlotBackgroundClass } from "@/lib/timetable-highlight";

export default async function TeacherDashboardPage() {
  const scope = await requireTeacherAccess();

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
  const todayDay =
    today.getDay() === 0
      ? "SUN"
      : (["MON", "TUE", "WED", "THU", "FRI", "SAT"][today.getDay() - 1] as
          | "MON"
          | "TUE"
          | "WED"
          | "THU"
          | "FRI"
          | "SAT");

  const [sectionCount, monthAttendanceStats, todayTimetable, notifications] =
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
          dayOfWeek: todayDay,
        },
        include: {
          section: {
            include: {
              class: true,
            },
          },
          staff: {
            select: {
              name: true,
              gender: true,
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

  const now = new Date();
  const nextClass = todayTimetable.find((slot) => {
    const [hour, minute] = slot.startTime.split(":").map(Number);
    const slotTime = new Date();
    slotTime.setHours(hour, minute, 0, 0);
    return slotTime > now;
  });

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
            <div className="text-2xl font-bold">{todayTimetable.length}</div>
            <p className="text-xs text-muted-foreground">Scheduled today</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Today&apos;s Timetable
            </CardTitle>
          </CardHeader>
          <CardContent>
            {todayTimetable.length === 0 ? (
              <p className="text-muted-foreground">
                No classes scheduled for today
              </p>
            ) : (
              <div className="space-y-3">
                {todayTimetable.map((slot) => {
                  const isCurrent = isCurrentTimeInRange(
                    slot.startTime,
                    slot.endTime,
                    scope.timeZone,
                  );
                  return (
                    <Link
                      key={slot.id}
                      href={`/teacher/sections/${slot.section.id}`}
                      className={cn(
                        "flex items-center justify-between rounded-lg border p-3 cursor-pointer hover:bg-muted",
                        isCurrent && getTimetableSlotBackgroundClass("active"),
                      )}
                    >
                      <div>
                        <div className="font-medium">
                          {slot.section.class.name}
                        </div>
                        <div className="text-sm text-muted-foreground">
                          {slot.section.name}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Badge variant={isCurrent ? "default" : "outline"}>
                          {formatTime(
                            new Date(`2024-01-01T${slot.startTime}`),
                            scope.timeZone,
                          )}
                        </Badge>
                        {slot.room ? (
                          <span className="text-sm text-muted-foreground">
                            Room {slot.room}
                          </span>
                        ) : null}
                      </div>
                    </Link>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5" />
              Next Class
            </CardTitle>
          </CardHeader>
          <CardContent>
            {nextClass ? (
              <Link
                href={
                  nextClass.section.meetingLink ||
                  `/teacher/sections/${nextClass.section.id}`
                }
                className={
                  "flex flex-col rounded-lg border p-3 cursor-pointer hover:bg-muted"
                }
                title="Click to join the meeting when the class has meeting link. If not available, click to view the class details."
              >
                <div className="font-bold">{nextClass.section.name}</div>
                <div className="text-sm text-muted-foreground">
                  {nextClass.section.class.name}
                </div>
                <div className="text-sm text-muted-foreground">
                  {nextClass.room || "No room assigned"}
                </div>
              </Link>
            ) : (
              <p className="text-muted-foreground">No more classes today</p>
            )}
          </CardContent>
        </Card>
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
                    {formatDate(notification.createdAt, scope.timeZone)}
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
