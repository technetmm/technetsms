import { DeviceApprovalTable } from "@/components/auth/device-approval-table";
import { TablePagination } from "@/components/shared/table-pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { prisma } from "@/lib/prisma";
import { getPaginatedPendingDeviceApprovalRows } from "@/lib/auth/device-approval-queue";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { StatCard } from "@/components/shared/stat-card";
import { RevenueChart } from "@/components/shared/revenue-chart";
import { TimezoneDisplay } from "@/components/shared/timezone-display";
import {
  Currency,
  EnrollmentStatus,
  PaymentStatus,
  StaffStatus,
} from "@/app/generated/prisma/enums";
import { formatMoney } from "@/lib/formatter";
import { parsePageParam } from "@/lib/pagination";
import { getLocale, getTranslations } from "next-intl/server";
import Link from "next/link";
import { createTimetableNowContext } from "@/lib/timetable-highlight";
import { resolveEffectiveTimeZone } from "@/lib/time-zone";
import { TodaySchedule } from "@/components/shared/today-schedule";
import { getReplacementClasses } from "@/app/(school)/school/timetable/actions";
import { activeTimetableWhereForDate } from "@/lib/timetable-effective";

export default async function DashboardPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string }>;
}) {
  const { page: pageParam } = await searchParams;
  const page = parsePageParam(pageParam);
  const [sessionUser, schoolId] = await Promise.all([
    requireSchoolAdminAccess(),
    requireTenant(),
  ]);
  const [t, locale] = await Promise.all([
    getTranslations("SchoolDashboard"),
    getLocale(),
  ]);
  const effectiveTimeZone = resolveEffectiveTimeZone(sessionUser.timeZone);
  const todayTimetableDay = createTimetableNowContext(
    new Date(),
    effectiveTimeZone,
  ).dayOfWeek;
  const todayInSchoolTimeZone = new Date(
    new Date().toLocaleString("en-US", { timeZone: effectiveTimeZone }),
  );
  const todayCancelDate = new Date(
    `${todayInSchoolTimeZone.toISOString().slice(0, 10)}T00:00:00.000Z`,
  );

  const startOfMonth = new Date();
  startOfMonth.setDate(1);
  startOfMonth.setHours(0, 0, 0, 0);
  const chartStartMonth = new Date(
    startOfMonth.getFullYear(),
    startOfMonth.getMonth() - 5,
    1,
  );

  const [
    studentCount,
    classCount,
    activeStaffCount,
    unpaidInvoicesCount,
    paymentRevenue,
    refundRevenue,
    recentPayments,
    recentRefunds,
    tenant,
    recentEnrollments,
    todayTimetableSlots,
    todayReplacementClasses,
    deviceApprovalRequests,
  ] = await Promise.all([
    prisma.student.count({ where: { schoolId } }),
    prisma.class.count({ where: { schoolId } }),
    prisma.staff.count({ where: { schoolId, status: StaffStatus.ACTIVE } }),
    prisma.invoice.count({
      where: {
        schoolId,
        status: { in: [PaymentStatus.UNPAID, PaymentStatus.PARTIAL] },
      },
    }),
    prisma.payment.aggregate({
      _sum: { amount: true },
      where: { schoolId, createdAt: { gte: startOfMonth } },
    }),
    prisma.refund.aggregate({
      _sum: { amount: true },
      where: { schoolId, createdAt: { gte: startOfMonth } },
    }),
    prisma.payment.findMany({
      where: { schoolId, createdAt: { gte: chartStartMonth } },
      select: { amount: true, createdAt: true },
    }),
    prisma.refund.findMany({
      where: { schoolId, createdAt: { gte: chartStartMonth } },
      select: { amount: true, createdAt: true },
    }),
    prisma.tenant.findFirst({
      where: { id: schoolId },
      select: { currency: true },
    }),
    prisma.enrollment.findMany({
      where: { schoolId },
      include: {
        student: { select: { name: true } },
        section: { include: { class: { select: { name: true } } } },
      },
      orderBy: { createdAt: "desc" },
      take: 5,
    }),
    prisma.timetable.findMany({
      where: {
        schoolId,
        dayOfWeek: todayTimetableDay,
        ...activeTimetableWhereForDate(todayCancelDate),
        cancellations: {
          none: {
            cancelDate: todayCancelDate,
          },
        },
      },
      orderBy: [{ startTime: "asc" }],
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
              where: { status: EnrollmentStatus.ACTIVE },
              select: { student: { select: { name: true } } },
            },
            staffMappings: {
              include: {
                staff: { select: { name: true, gender: true } },
              },
            },
          },
        },
      },
    }),
    getReplacementClasses({ replacementDateFrom: todayCancelDate }),
    getPaginatedPendingDeviceApprovalRows(
      {
        role: sessionUser.role,
        schoolId: sessionUser.schoolId,
      },
      { page },
    ),
  ]);

  const monthlyRevenue =
    Number(paymentRevenue._sum.amount ?? 0) -
    Number(refundRevenue._sum.amount ?? 0);
  const currency = tenant?.currency ?? Currency.USD;
  const monthlyRevenueChart = Array.from({ length: 6 }).map((_, index) => {
    const date = new Date(
      chartStartMonth.getFullYear(),
      chartStartMonth.getMonth() + index,
      1,
    );

    const paymentTotal = recentPayments
      .filter(
        (payment) =>
          payment.createdAt.getFullYear() === date.getFullYear() &&
          payment.createdAt.getMonth() === date.getMonth(),
      )
      .reduce((sum, payment) => sum + Number(payment.amount), 0);

    const refundTotal = recentRefunds
      .filter(
        (refund) =>
          refund.createdAt.getFullYear() === date.getFullYear() &&
          refund.createdAt.getMonth() === date.getMonth(),
      )
      .reduce((sum, refund) => sum + Number(refund.amount), 0);

    return {
      month: date.toLocaleString(locale, { month: "short" }),
      value: paymentTotal - refundTotal,
    };
  });
  const tableMessages = {
    errors: {
      unableToProcess: t("deviceTable.errors.unableToProcess"),
    },
    success: {
      approved: t("deviceTable.success.approved"),
      denied: t("deviceTable.success.denied"),
    },
    columns: {
      requester: t("deviceTable.columns.requester"),
      role: t("deviceTable.columns.role"),
      school: t("deviceTable.columns.school"),
      requested: t("deviceTable.columns.requested"),
      deviceIp: t("deviceTable.columns.deviceIp"),
      status: t("deviceTable.columns.status"),
      actions: t("deviceTable.columns.actions"),
    },
    roleLabels: {
      superAdmin: t("deviceTable.roleLabels.superAdmin"),
      schoolSuperAdmin: t("deviceTable.roleLabels.schoolSuperAdmin"),
      schoolAdmin: t("deviceTable.roleLabels.schoolAdmin"),
      teacher: t("deviceTable.roleLabels.teacher"),
      student: t("deviceTable.roleLabels.student"),
    },
    fallbacks: {
      unnamedUser: t("deviceTable.fallbacks.unnamedUser"),
      notAvailable: t("deviceTable.fallbacks.notAvailable"),
    },
    actions: {
      deny: t("deviceTable.actions.deny"),
      denying: t("deviceTable.actions.denying"),
      approve: t("deviceTable.actions.approve"),
      approving: t("deviceTable.actions.approving"),
    },
    empty: t("deviceTable.empty"),
  };
  const todayReplacementSlots = todayReplacementClasses
    .filter(
      (replacement) =>
        replacement.replacementDate.getTime() === todayCancelDate.getTime(),
    )
    .map((replacement) => ({
      id: `replacement-${replacement.id}`,
      dayOfWeek: todayTimetableDay,
      startTime: replacement.startTime,
      endTime: replacement.endTime,
      room: replacement.room,
      staff: replacement.staff,
      section: replacement.section,
      isCancelled: false,
      isReplacement: true,
      replacementClassId: replacement.id,
      timetableId: replacement.timetableId,
      originalDate: replacement.originalDate.toISOString().slice(0, 10),
      replacementDate: replacement.replacementDate.toISOString().slice(0, 10),
    }));
  const todayScheduleSlots = [
    ...todayTimetableSlots,
    ...todayReplacementSlots,
  ].sort((a, b) => a.startTime.localeCompare(b.startTime));

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            {t("eyebrow")}
          </p>
          <h2 className="text-2xl font-semibold">{t("title")}</h2>
        </div>
        <TimezoneDisplay />
      </div>
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title={t("stats.totalStudents")}
          value={studentCount.toString()}
        />
        <StatCard
          title={t("stats.activeClasses")}
          value={classCount.toString()}
        />
        <StatCard
          title={t("stats.monthlyRevenue")}
          value={formatMoney(monthlyRevenue, currency)}
        />
        <StatCard
          title={t("stats.activeStaff")}
          value={activeStaffCount.toString()}
          hint={t("stats.unpaidInvoicesHint", { count: unpaidInvoicesCount })}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <RevenueChart
          title={t("charts.monthlyRevenue")}
          data={monthlyRevenueChart}
        />
        <div className="rounded-lg border bg-background p-6">
          <h3 className="text-sm font-medium text-muted-foreground">
            {t("highlights.title")}
          </h3>
          <ul className="mt-4 space-y-3 text-sm">
            <li>{t("highlights.topProgram")}</li>
            <li>{t("highlights.avgAttendance")}</li>
            <li>{t("highlights.pendingInvoices")}</li>
          </ul>
        </div>
      </div>

      <TodaySchedule
        timetableSlots={todayScheduleSlots}
        timeZone={effectiveTimeZone}
        sectionHrefPrefix="/school/sections"
      />

      <div className="grid gap-4 lg:grid-cols-[1.5fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>{t("operations.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <Badge variant="outline">
                {t("operations.unpaidInvoices", { count: unpaidInvoicesCount })}
              </Badge>
              <Badge variant="outline">
                {t("operations.recentAdmissions", {
                  count: recentEnrollments.length,
                })}
              </Badge>
            </div>
            <div className="space-y-2">
              {recentEnrollments.length > 0 ? (
                recentEnrollments.map((enrollment) => (
                  <div
                    key={enrollment.id}
                    className="flex items-center justify-between rounded-md border px-3 py-2"
                  >
                    <div>
                      <p className="text-sm font-medium">
                        {enrollment.student.name}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        {enrollment.section.class.name} /{" "}
                        {enrollment.section.name}
                      </p>
                    </div>
                    <p className="text-xs text-muted-foreground">
                      {new Intl.DateTimeFormat(locale, {
                        dateStyle: "medium",
                      }).format(enrollment.createdAt)}
                    </p>
                  </div>
                ))
              ) : (
                <p className="text-sm text-muted-foreground">
                  {t("operations.noAdmissions")}
                </p>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("quickActions.title")}</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            <Button asChild className="justify-start" variant="outline">
              <Link href="/school/students/create">
                {t("quickActions.addStudent")}
              </Link>
            </Button>
            <Button asChild className="justify-start" variant="outline">
              <Link href="/school/enrollments/create">
                {t("quickActions.enrollStudent")}
              </Link>
            </Button>
            <Button asChild className="justify-start" variant="outline">
              <Link href="/school/invoices">
                {t("quickActions.manageInvoices")}
              </Link>
            </Button>
            <Button asChild className="justify-start" variant="outline">
              <Link href="/school/attendance">
                {t("quickActions.takeAttendance")}
              </Link>
            </Button>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("deviceApprovals.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          <DeviceApprovalTable
            initialRequests={deviceApprovalRequests.items}
            locale={locale}
            messages={tableMessages}
          />
          <TablePagination
            pagination={deviceApprovalRequests}
            pathname="/school/dashboard"
          />
        </CardContent>
      </Card>
    </div>
  );
}
