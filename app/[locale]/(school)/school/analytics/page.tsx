import { prisma } from "@/lib/prisma";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { StatCard } from "@/components/shared/stat-card";
import {
  StudentAttendanceTrendChart,
  type AttendanceTrendPoint,
} from "@/components/analytics/student-attendance-trend-chart";
import {
  AttendanceStatus,
  EnrollmentStatus,
  StaffStatus,
  StudentStatus,
} from "@/app/generated/prisma/enums";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { formatMoney } from "@/lib/formatter";
import { getLocale, getTranslations } from "next-intl/server";
import { RevenueChart } from "@/components/shared/revenue-chart";

function toYmd(date: Date) {
  return date.toISOString().slice(0, 10);
}

function getDurationHours(startTime: string, endTime: string) {
  const [startHour, startMinute] = startTime.split(":").map(Number);
  const [endHour, endMinute] = endTime.split(":").map(Number);
  const durationMinutes =
    endHour * 60 + endMinute - (startHour * 60 + startMinute);

  return Math.max(0, durationMinutes / 60);
}

function toDayOfWeek(value: Date) {
  const dayMap = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"] as const;

  return dayMap[value.getDay()];
}

function attendanceSlotKey(sectionId: string, date: Date) {
  return `${sectionId}:${toYmd(date)}`;
}

function formatHours(value: number) {
  return value.toLocaleString("en-US", {
    maximumFractionDigits: 1,
    minimumFractionDigits: value % 1 === 0 ? 0 : 1,
  });
}

function formatSalaryRateType(value: string) {
  return value
    .replace("PER_", "")
    .toLowerCase()
    .replace(/^\w/, (letter) => letter.toUpperCase());
}

export default async function AnalyticsPage() {
  await requireSchoolAdminAccess();
  const [t, locale] = await Promise.all([
    getTranslations("AnalyticsPage"),
    getLocale(),
  ]);
  const schoolId = await requireTenant();

  const from = new Date();
  from.setDate(from.getDate() - 29);
  from.setHours(0, 0, 0, 0);

  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const chartStartMonth = new Date(
    monthStart.getFullYear(),
    monthStart.getMonth() - 5,
    1,
  );
  const nextMonthStart = new Date(
    monthStart.getFullYear(),
    monthStart.getMonth() + 1,
    1,
  );

  const [
    total,
    present,
    absent,
    late,
    leave,
    grouped,
    activeStudents,
    activeEnrollments,
    activeSections,
    activeStaff,
    attendanceRecords,
    teachers,
    recentInvoices,
  ] = await Promise.all([
    prisma.attendance.count({ where: { schoolId, date: { gte: from } } }),
    prisma.attendance.count({
      where: {
        schoolId,
        date: { gte: from },
        status: AttendanceStatus.PRESENT,
      },
    }),
    prisma.attendance.count({
      where: {
        schoolId,
        date: { gte: from },
        status: AttendanceStatus.ABSENT,
      },
    }),
    prisma.attendance.count({
      where: { schoolId, date: { gte: from }, status: AttendanceStatus.LATE },
    }),
    prisma.attendance.count({
      where: { schoolId, date: { gte: from }, status: AttendanceStatus.LEAVE },
    }),
    prisma.attendance.groupBy({
      by: ["date", "status"],
      where: { schoolId, date: { gte: from } },
      _count: { _all: true },
      orderBy: { date: "asc" },
    }),
    prisma.student.count({
      where: { schoolId, status: StudentStatus.ACTIVE },
    }),
    prisma.enrollment.count({
      where: { schoolId, status: EnrollmentStatus.ACTIVE },
    }),
    prisma.section.count({ where: { schoolId } }),
    prisma.staff.count({
      where: { schoolId, status: StaffStatus.ACTIVE },
    }),
    prisma.attendance.findMany({
      where: { schoolId, date: { gte: from } },
      select: {
        status: true,
        enrollment: {
          select: {
            id: true,
            student: { select: { name: true } },
            section: {
              select: {
                id: true,
                name: true,
                class: { select: { name: true } },
              },
            },
          },
        },
      },
    }),
    prisma.staff.findMany({
      where: { schoolId, status: StaffStatus.ACTIVE, sections: { some: {} } },
      orderBy: { name: "asc" },
      select: {
        id: true,
        name: true,
        salaryRate: true,
        salaryRateType: true,
        salaryCurrency: true,
        attendanceLogs: {
          where: { date: { gte: from } },
          select: { sectionId: true, date: true, status: true },
        },
        sections: {
          select: { sectionId: true },
        },
        timetables: {
          select: {
            sectionId: true,
            dayOfWeek: true,
            startTime: true,
            endTime: true,
          },
        },
        replacementClasses: {
          where: { replacementDate: { gte: from } },
          select: {
            sectionId: true,
            replacementDate: true,
          },
        },
      },
    }),
    prisma.invoice.findMany({
      where: { schoolId, createdAt: { gte: chartStartMonth } },
      select: { finalAmount: true, createdAt: true },
    }),
  ]);

  const rate = total > 0 ? (present / total) * 100 : 0;
  const absenceRate = total > 0 ? ((absent + leave) / total) * 100 : 0;
  const lateRate = total > 0 ? (late / total) * 100 : 0;

  const map = new Map<string, AttendanceTrendPoint>();
  for (const row of grouped) {
    const key = toYmd(row.date);
    const existing = map.get(key) ?? {
      day: key.slice(5),
      present: 0,
      absent: 0,
      late: 0,
      leave: 0,
    };
    const count = row._count._all;
    if (row.status === AttendanceStatus.PRESENT) existing.present += count;
    if (row.status === AttendanceStatus.ABSENT) existing.absent += count;
    if (row.status === AttendanceStatus.LATE) existing.late += count;
    if (row.status === AttendanceStatus.LEAVE) existing.leave += count;
    map.set(key, existing);
  }

  const data = Array.from(map.values());
  const sectionStats = new Map<
    string,
    {
      label: string;
      total: number;
      present: number;
      absent: number;
      late: number;
      leave: number;
    }
  >();
  const studentWatch = new Map<
    string,
    {
      name: string;
      section: string;
      absent: number;
      late: number;
      leave: number;
    }
  >();

  for (const record of attendanceRecords) {
    const section = record.enrollment.section;
    const sectionLabel = `${section.class.name} / ${section.name}`;
    const sectionRow = sectionStats.get(section.id) ?? {
      label: sectionLabel,
      total: 0,
      present: 0,
      absent: 0,
      late: 0,
      leave: 0,
    };
    sectionRow.total += 1;

    const studentRow = studentWatch.get(record.enrollment.id) ?? {
      name: record.enrollment.student.name,
      section: sectionLabel,
      absent: 0,
      late: 0,
      leave: 0,
    };

    if (record.status === AttendanceStatus.PRESENT) sectionRow.present += 1;
    if (record.status === AttendanceStatus.ABSENT) {
      sectionRow.absent += 1;
      studentRow.absent += 1;
    }
    if (record.status === AttendanceStatus.LATE) {
      sectionRow.late += 1;
      studentRow.late += 1;
    }
    if (record.status === AttendanceStatus.LEAVE) {
      sectionRow.leave += 1;
      studentRow.leave += 1;
    }

    sectionStats.set(section.id, sectionRow);
    studentWatch.set(record.enrollment.id, studentRow);
  }

  const topSections = Array.from(sectionStats.values())
    .map((section) => ({
      ...section,
      rate: section.total > 0 ? (section.present / section.total) * 100 : 0,
    }))
    .sort((a, b) => b.rate - a.rate)
    .slice(0, 5);
  const needsAttention = Array.from(studentWatch.values())
    .map((student) => ({
      ...student,
      score: student.absent * 2 + student.late + student.leave,
    }))
    .filter((student) => student.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 5);
  const statusMix = [
    { label: t("statusMix.present"), value: present, percent: rate },
    {
      label: t("statusMix.absent"),
      value: absent,
      percent: total > 0 ? (absent / total) * 100 : 0,
    },
    { label: t("statusMix.late"), value: late, percent: lateRate },
    {
      label: t("statusMix.leave"),
      value: leave,
      percent: total > 0 ? (leave / total) * 100 : 0,
    },
  ];
  const teacherRows = teachers.map((teacher) => {
    const sectionIds = new Set([
      ...teacher.sections.map((section) => section.sectionId),
      ...teacher.timetables.map((timetable) => timetable.sectionId),
    ]);
    const dailyHours = new Map<string, number>();
    let weeklyHours = 0;
    let monthlyHours = 0;

    for (const timetable of teacher.timetables) {
      const hours = getDurationHours(timetable.startTime, timetable.endTime);
      dailyHours.set(
        timetable.dayOfWeek,
        (dailyHours.get(timetable.dayOfWeek) ?? 0) + hours,
      );
      weeklyHours += hours;
    }

    for (
      const date = new Date(monthStart);
      date < nextMonthStart;
      date.setDate(date.getDate() + 1)
    ) {
      monthlyHours += dailyHours.get(toDayOfWeek(date)) ?? 0;
    }

    const replacementSlotKeys = new Set(
      teacher.replacementClasses.map((replacement) =>
        attendanceSlotKey(replacement.sectionId, replacement.replacementDate),
      ),
    );
    const replacementAttendanceLogs = new Map(
      teacher.attendanceLogs
        .filter((attendance) =>
          replacementSlotKeys.has(
            attendanceSlotKey(attendance.sectionId, attendance.date),
          ),
        )
        .map((attendance) => [
          attendanceSlotKey(attendance.sectionId, attendance.date),
          attendance,
        ]),
    );
    const regularAttendanceLogs = teacher.attendanceLogs.filter(
      (attendance) =>
        !replacementSlotKeys.has(
          attendanceSlotKey(attendance.sectionId, attendance.date),
        ),
    );
    const attendanceTotal =
      regularAttendanceLogs.length + teacher.replacementClasses.length;
    const regularAttendancePresent = regularAttendanceLogs.filter(
      (attendance) => attendance.status === AttendanceStatus.PRESENT,
    ).length;
    const replacementAttendancePresent = teacher.replacementClasses.filter(
      (replacement) =>
        replacementAttendanceLogs.get(
          attendanceSlotKey(replacement.sectionId, replacement.replacementDate),
        )?.status === AttendanceStatus.PRESENT,
    ).length;
    const attendancePresent =
      regularAttendancePresent + replacementAttendancePresent;
    const attendanceRate =
      attendanceTotal > 0 ? (attendancePresent / attendanceTotal) * 100 : 0;
    const averageDailyHours =
      dailyHours.size > 0 ? weeklyHours / dailyHours.size : 0;

    return {
      id: teacher.id,
      name: teacher.name,
      sectionCount: sectionIds.size,
      averageDailyHours,
      weeklyHours,
      monthlyHours,
      salary: `${formatMoney(
        Number(teacher.salaryRate),
        teacher.salaryCurrency,
      )} / ${formatSalaryRateType(teacher.salaryRateType)}`,
      attendancePresent,
      attendanceTotal,
      attendanceRate,
    };
  });

  const monthlyRevenueChart = Array.from({ length: 6 }).map((_, index) => {
    const date = new Date(
      chartStartMonth.getFullYear(),
      chartStartMonth.getMonth() + index,
      1,
    );

    const invoiceTotal = recentInvoices
      .filter(
        (invoice) =>
          invoice.createdAt.getFullYear() === date.getFullYear() &&
          invoice.createdAt.getMonth() === date.getMonth(),
      )
      .reduce((sum, invoice) => sum + Number(invoice.finalAmount), 0);

    return {
      month: date.toLocaleString(locale, { month: "short" }),
      value: invoiceTotal,
    };
  });

  return (
    <div className="space-y-6">
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        <StatCard
          title={t("stats.activeStudents")}
          value={activeStudents.toString()}
          hint={t("stats.activeStudentsHint")}
        />
        <StatCard
          title={t("stats.activeEnrollments")}
          value={activeEnrollments.toString()}
          hint={t("stats.activeEnrollmentsHint")}
        />
        <StatCard
          title={t("stats.activeSections")}
          value={activeSections.toString()}
          hint={t("stats.activeSectionsHint")}
        />
        <StatCard
          title={t("stats.activeStaff")}
          value={activeStaff.toString()}
          hint={t("stats.activeStaffHint")}
        />
      </div>

      <div className="grid gap-4">
        <RevenueChart
          title={t("charts.monthlyRevenue")}
          data={monthlyRevenueChart}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-[2fr_1fr]">
        <StudentAttendanceTrendChart
          data={data}
          title={t("charts.attendanceTrend")}
        />
        <Card>
          <CardHeader>
            <CardTitle>{t("statusMix.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {statusMix.map((item) => (
              <div key={item.label} className="space-y-2">
                <div className="flex items-center justify-between gap-3 text-sm">
                  <span className="font-medium">{item.label}</span>
                  <span className="text-muted-foreground">
                    {item.value} / {item.percent.toFixed(1)}%
                  </span>
                </div>
                <Progress value={item.percent} />
              </div>
            ))}
          </CardContent>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card>
          <CardHeader>
            <CardTitle>{t("sections.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {topSections.length > 0 ? (
              topSections.map((section) => (
                <div
                  key={section.label}
                  className="rounded-md border px-3 py-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">{section.label}</p>
                      <p className="text-xs text-muted-foreground">
                        {t("sections.recorded", { count: section.total })}
                      </p>
                    </div>
                    <Badge variant="outline">{section.rate.toFixed(1)}%</Badge>
                  </div>
                  <Progress value={section.rate} className="mt-3" />
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("sections.empty")}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("attention.title")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-md border px-3 py-2">
                <p className="text-xs text-muted-foreground">
                  {t("attention.absenceRate")}
                </p>
                <p className="text-lg font-semibold">
                  {absenceRate.toFixed(1)}%
                </p>
              </div>
              <div className="rounded-md border px-3 py-2">
                <p className="text-xs text-muted-foreground">
                  {t("attention.lateRate")}
                </p>
                <p className="text-lg font-semibold">{lateRate.toFixed(1)}%</p>
              </div>
              <div className="rounded-md border px-3 py-2">
                <p className="text-xs text-muted-foreground">
                  {t("attention.records")}
                </p>
                <p className="text-lg font-semibold">{total}</p>
              </div>
            </div>
            {needsAttention.length > 0 ? (
              needsAttention.map((student) => (
                <div
                  key={`${student.name}-${student.section}`}
                  className="rounded-md border px-3 py-2"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-medium">{student.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {student.section}
                      </p>
                    </div>
                    <Badge variant="outline">
                      {t("attention.score", { count: student.score })}
                    </Badge>
                  </div>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {t("attention.breakdown", {
                      absent: student.absent,
                      late: student.late,
                      leave: student.leave,
                    })}
                  </p>
                </div>
              ))
            ) : (
              <p className="text-sm text-muted-foreground">
                {t("attention.empty")}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("teachers.title")}</CardTitle>
        </CardHeader>
        <CardContent>
          {teacherRows.length > 0 ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-190 text-sm">
                <thead>
                  <tr className="border-b text-left text-xs font-medium uppercase text-muted-foreground">
                    <th className="py-3 pr-4">{t("teachers.columns.name")}</th>
                    <th className="py-3 pr-4">
                      {t("teachers.columns.sections")}
                    </th>
                    <th className="py-3 pr-4">
                      {t("teachers.columns.dayHours")}
                    </th>
                    <th className="py-3 pr-4">
                      {t("teachers.columns.weekHours")}
                    </th>
                    <th className="py-3 pr-4">
                      {t("teachers.columns.monthHours")}
                    </th>
                    <th className="py-3 pr-4">
                      {t("teachers.columns.salary")}
                    </th>
                    <th className="py-3">{t("teachers.columns.attendance")}</th>
                  </tr>
                </thead>
                <tbody>
                  {teacherRows
                    .sort((a, b) => b.monthlyHours - a.monthlyHours)
                    .map((teacher) => (
                      <tr key={teacher.id} className="border-b last:border-0">
                        <td className="py-3 pr-4 font-medium">
                          {teacher.name}
                        </td>
                        <td className="py-3 pr-4">{teacher.sectionCount}</td>
                        <td className="py-3 pr-4">
                          {t("teachers.hours", {
                            count: formatHours(teacher.averageDailyHours),
                          })}
                        </td>
                        <td className="py-3 pr-4">
                          {t("teachers.hours", {
                            count: formatHours(teacher.weeklyHours),
                          })}
                        </td>
                        <td className="py-3 pr-4">
                          {t("teachers.hours", {
                            count: formatHours(teacher.monthlyHours),
                          })}
                        </td>
                        <td className="py-3 pr-4">{teacher.salary}</td>
                        <td className="py-3">
                          <div className="space-y-2">
                            <div className="flex items-center justify-between gap-3">
                              <span className="text-muted-foreground">
                                {teacher.attendancePresent}/
                                {teacher.attendanceTotal}
                              </span>
                              <Badge variant="outline">
                                {teacher.attendanceRate.toFixed(1)}%
                              </Badge>
                            </div>
                            <Progress value={teacher.attendanceRate} />
                          </div>
                        </td>
                      </tr>
                    ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t("teachers.empty")}
            </p>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
