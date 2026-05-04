import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Clock, DollarSign, Bell, BookOpen, TrendingUp } from "lucide-react";
import { getStudentDashboard } from "@/app/[locale]/(student)/student/actions";
import { formatDate } from "@/lib/timezone";
import { getTranslations } from "next-intl/server";
import Link from "next/link";
import { formatMoney } from "@/lib/formatter";
import { prisma } from "@/lib/prisma";
import { getServerAuth } from "@/auth";
import { Currency as CurrencyEnum } from "@/app/generated/prisma/enums";
import { TodayTimetable } from "@/components/shared/today-timetable";

export default async function StudentDashboardPage() {
  const t = await getTranslations("StudentDashboard");
  const dashboardData = await getStudentDashboard();
  const session = await getServerAuth();
  const tenant = await prisma.tenant.findFirst({
    where: {
      id: session?.user.schoolId ?? "",
    },
    select: {
      currency: true,
    },
  });
  const currency = tenant?.currency ?? CurrencyEnum.MMK;

  if (!dashboardData) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Student Dashboard</CardTitle>
        </CardHeader>
        <CardContent>
          Your student profile is not linked yet. Please contact your school
          admin.
        </CardContent>
      </Card>
    );
  }

  const {
    enrollments,
    attendanceSummary,
    pendingFees,
    notifications,
    todayTimetable,
    timeZone,
  } = dashboardData;

  // Find next class
  const now = new Date();
  const nextClass = todayTimetable.find((timetable) => {
    const [hour, minute] = timetable.startTime.split(":").map(Number);
    const classTime = new Date();
    classTime.setHours(hour, minute, 0, 0);
    return classTime > now;
  });

  const totalPresent = attendanceSummary.PRESENT || 0;
  const totalAbsent = attendanceSummary.ABSENT || 0;
  const totalLate = attendanceSummary.LATE || 0;
  const totalClasses = totalPresent + totalAbsent + totalLate;
  const attendanceRate =
    totalClasses > 0 ? Math.round((totalPresent / totalClasses) * 100) : 0;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <div className="text-sm text-muted-foreground">
          Timezone: {timeZone}
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Active Courses
            </CardTitle>
            <BookOpen className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{enrollments.length}</div>
            <p className="text-xs text-muted-foreground">Currently enrolled</p>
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
            <CardTitle className="text-sm font-medium">Pending Fees</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{pendingFees.length}</div>
            <p className="text-xs text-muted-foreground">Unpaid invoices</p>
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <TodayTimetable timetableSlots={todayTimetable} timeZone={timeZone} />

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

      {/* Pending Fees */}
      {pendingFees.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <DollarSign className="h-5 w-5" />
              Pending Fees
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {pendingFees.slice(0, 3).map((invoice) => (
                <div
                  key={invoice.id}
                  className="flex items-center justify-between p-3 rounded-lg border"
                >
                  <div>
                    <div className="font-medium">
                      {invoice.enrollment?.section?.class?.name || "Course"}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      Due: {formatDate(invoice.dueDate, timeZone)}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-medium">
                      {formatMoney(Number(invoice.finalAmount), currency)}
                    </div>
                    <Badge
                      variant={
                        invoice.status === "UNPAID" ? "default" : "outline"
                      }
                    >
                      {invoice.status}
                    </Badge>
                  </div>
                </div>
              ))}
              {pendingFees.length > 3 && (
                <Link href="/student/fees">
                  <Button variant="outline" className="w-full">
                    View All Fees ({pendingFees.length})
                  </Button>
                </Link>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Recent Notifications */}
      {notifications.length > 0 && (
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
                <div key={notification.id} className="p-3 rounded-lg border">
                  <div className="font-medium">{notification.title}</div>
                  <div className="text-sm text-muted-foreground">
                    {notification.message}
                  </div>
                  <div className="text-xs text-muted-foreground mt-1">
                    {formatDate(notification.createdAt, timeZone)}
                  </div>
                </div>
              ))}
              {notifications.length > 3 && (
                <Link href="/student/notifications">
                  <Button variant="outline" className="w-full">
                    View All Notifications
                  </Button>
                </Link>
              )}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
