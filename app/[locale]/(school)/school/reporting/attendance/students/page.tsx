import { requireSchoolAdminAccess } from "@/lib/rbac";
import { PageHeader } from "@/components/shared/page-header";
import { getTranslations } from "next-intl/server";
import { MonthYearFilter } from "@/components/reporting/month-year-filter";
import { StudentFilter } from "@/components/reporting/student-filter";
import { prisma } from "@/lib/prisma";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ExportStudentAttendanceButton } from "./export-button";
import { AttendanceStatus, DayOfWeek } from "@/app/generated/prisma/enums";
import {
  buildTimetableDateMap,
  timetableOverlapsDateRangeWhere,
} from "@/lib/timetable-effective";
import { getDayOfWeekAbbreviation } from "@/lib/formatter";
import { cn } from "@/lib/utils";

export default async function StudentAttendanceReportPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string; studentId?: string }>;
}) {
  const user = await requireSchoolAdminAccess();
  const t = await getTranslations("ReportingPage");

  const params = await searchParams;
  const currentDate = new Date();
  const currentMonth = currentDate.getMonth() + 1;
  const currentYear = currentDate.getFullYear();

  const month = params.month ? parseInt(params.month) : currentMonth;
  const year = params.year ? parseInt(params.year) : currentYear;

  const startDate = new Date(Date.UTC(year, month - 1, 1));
  const endDate = new Date(Date.UTC(year, month, 0, 23, 59, 59, 999));

  const daysInMonth = endDate.getUTCDate();

  const studentList = await prisma.student.findMany({
    where: {
      schoolId: user.schoolId!,
      enrollments: { some: { status: "ACTIVE" } },
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  const studentId =
    params.studentId ||
    (studentList.length > 0 ? studentList[0].id : undefined);

  let sections: {
    id: string;
    name: string;
    className: string;
    enrollmentId: string;
    timetables: any[];
  }[] = [];
  let studentName = "";
  let attendanceRecords: any[] = [];
  let timetables: {
    sectionId: string;
    dayOfWeek: DayOfWeek;
    effectiveFrom: Date | null;
    effectiveTo: Date | null;
  }[] = [];
  let replacementClasses: any[] = [];
  let sectionTransfers: any[] = [];

  if (studentId) {
    const studentWithEnrollments = await prisma.student.findUnique({
      where: { id: studentId },
      include: {
        enrollments: {
          include: {
            section: {
              include: { class: true, timetables: true },
            },
          },
        },
      },
    });

    if (studentWithEnrollments) {
      studentName = studentWithEnrollments.name;
      sections = studentWithEnrollments.enrollments.map((e) => ({
        id: e.section.id,
        name: e.section.name,
        className: e.section.class.name,
        enrollmentId: e.id,
        timetables: e.section.timetables,
      }));
    }

    attendanceRecords = await prisma.attendance.findMany({
      where: {
        schoolId: user.schoolId!,
        enrollment: {
          studentId: studentId,
        },
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: {
        enrollment: true,
      },
    });

    const sectionIds = sections.map((s) => s.id);
    timetables = await prisma.timetable.findMany({
      where: {
        schoolId: user.schoolId!,
        sectionId: { in: sectionIds },
        ...timetableOverlapsDateRangeWhere(startDate, endDate),
      },
      select: {
        sectionId: true,
        dayOfWeek: true,
        effectiveFrom: true,
        effectiveTo: true,
      },
    });

    replacementClasses = await prisma.replacementClass.findMany({
      where: {
        schoolId: user.schoolId!,
        replacementDate: {
          gte: startDate,
          lte: endDate,
        },
        section: {
          enrollments: { some: { studentId: studentId } },
        },
      },
      select: {
        id: true,
        sectionId: true,
        replacementDate: true,
      },
    });

    sectionTransfers = await prisma.sectionTransfer.findMany({
      where: {
        studentId: studentId,
        tenantId: user.schoolId!,
      },
    });
  }

  console.log(sectionTransfers);

  // Group attendance by enrollmentId -> date (day of month) -> status
  const attendanceMap: Record<string, Record<number, string>> = {};
  attendanceRecords.forEach((record) => {
    const day = record.date.getUTCDate();
    const enrollmentId = record.enrollment.id;
    if (!attendanceMap[enrollmentId]) {
      attendanceMap[enrollmentId] = {};
    }
    attendanceMap[enrollmentId][day] = record.status;
  });

  const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  // Group timetables by sectionId -> active day of month.
  const timetableMap = buildTimetableDateMap(timetables, {
    daysArray,
    month,
    year,
  });

  const replacementMap: Record<string, Set<number>> = {};
  replacementClasses.forEach((replacement) => {
    const day = new Date(replacement.replacementDate).getUTCDate();
    replacementMap[replacement.sectionId] ??= new Set();
    replacementMap[replacement.sectionId].add(day);
  });

  const getStatusLabel = (status: string, isReplacement: boolean) => {
    if (!status) return "-";
    if (status === "PRESENT" && isReplacement) return "R";

    switch (status) {
      case "PRESENT":
        return "P";
      case "ABSENT":
        return "A";
      case "LATE":
        return "L";
      case "LEAVE":
        return "V";
      default:
        return "-";
    }
  };

  const today =
    month === currentMonth && year === currentYear
      ? currentDate.getDate()
      : null;

  return (
    <div className="flex-1 space-y-4 p-4 md:p-8 pt-6">
      <PageHeader
        title={t("reports.studentAttendance.title")}
        description={t("reports.studentAttendance.description")}
      />

      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-4">
          <StudentFilter
            studentList={studentList}
            defaultStudentId={studentId}
          />
          <MonthYearFilter
            defaultMonth={currentMonth}
            defaultYear={currentYear}
          />
        </div>
        {studentId && sections.length > 0 && (
          <ExportStudentAttendanceButton
            studentName={studentName}
            sections={sections}
            attendanceMap={attendanceMap}
            timetableMap={timetableMap}
            daysArray={daysArray}
            month={month}
            year={year}
          />
        )}
      </div>

      <div className="rounded-md border overflow-x-auto bg-card">
        <Table className="min-w-max">
          <TableHeader>
            <TableRow>
              <TableHead className="sticky left-0 bg-muted w-50 z-10">
                Section
              </TableHead>
              {daysArray.map((day) => (
                <TableHead
                  key={day}
                  className={cn(
                    "text-center w-14 h-16 px-1 border border-b-4 -rotate-45",
                    today === day && "border-b-emerald-500",
                  )}
                >
                  <span className="whitespace-nowrap text-xs font-semibold">
                    {day}/{getDayOfWeekAbbreviation(day, month, year)}
                  </span>
                </TableHead>
              ))}
              <TableHead className="text-center min-w-15 border border-b-4">
                Present
              </TableHead>
              <TableHead className="text-center min-w-15 border border-b-4">
                Absent
              </TableHead>
              <TableHead className="text-center min-w-15 border border-b-4">
                Late
              </TableHead>
              <TableHead className="text-center min-w-15 border border-b-4">
                Leave
              </TableHead>
              <TableHead className="text-center min-w-15 border border-b-4">
                Replacement
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {!studentId ? (
              <TableRow>
                <TableCell
                  colSpan={daysInMonth + 5}
                  className="text-center py-8 text-muted-foreground"
                >
                  Please select a student.
                </TableCell>
              </TableRow>
            ) : sections.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={daysInMonth + 5}
                  className="text-center py-8 text-muted-foreground"
                >
                  This student is not enrolled in any sections.
                </TableCell>
              </TableRow>
            ) : (
              sections.map((section) => {
                let presentCount = 0;
                let absentCount = 0;
                let lateCount = 0;
                let leaveCount = 0;
                let replacementCount = 0;

                const sectionRecords =
                  attendanceMap[section.enrollmentId] || {};
                const sectionReplacements = replacementMap[section.id];
                const sectionTransferEffecitveDate = sectionTransfers.some(
                  (t) => {
                    const effectiveDate = new Date(t.effectiveDate);
                    const isFromSectionEffectiveDate =
                      effectiveDate.getDate() === 1;
                    const isFromSectionEffectiveMonth =
                      effectiveDate.getMonth() < month;
                    const isFromSectionEffectiveYear =
                      effectiveDate.getFullYear() <= year;
                    const isToSectionEffectiveMonth =
                      effectiveDate.getMonth() >= month;
                    const isToSectionEffectiveYear =
                      effectiveDate.getFullYear() >= year;

                    if (t.fromSectionId === section.id) {
                      if (
                        isFromSectionEffectiveDate &&
                        isFromSectionEffectiveMonth &&
                        isFromSectionEffectiveYear
                      ) {
                        return true;
                      } else {
                        return false;
                      }
                    } else if (t.toSectionId === section.id) {
                      if (
                        isToSectionEffectiveMonth &&
                        isToSectionEffectiveYear
                      ) {
                        return true;
                      } else {
                        return false;
                      }
                    }
                    return false;
                  },
                );

                if (sectionTransferEffecitveDate) return null;

                return (
                  <TableRow key={section.id}>
                    <TableCell className="sticky left-0 bg-background font-medium z-10 shadow-[1px_0_0_0_#e5e7eb] dark:shadow-[1px_0_0_0_#1f2937]">
                      {section.name}
                    </TableCell>
                    {daysArray.map((day) => {
                      const status = sectionRecords[day];
                      if (status === "PRESENT") presentCount++;
                      if (status === "ABSENT") absentCount++;
                      if (status === "LATE") lateCount++;
                      if (status === "LEAVE") leaveCount++;
                      let hasTimetable = timetableMap[section.id]?.has(day);

                      if (sectionTransfers.length > 0) {
                        hasTimetable =
                          timetableMap[section.id]?.has(day) &&
                          sectionTransfers.some((transfer) => {
                            const transferDate =
                              transfer.effectiveDate ?? transfer.createdAt;

                            const isAfterTransfer =
                              new Date(transferDate) <
                              new Date(Date.UTC(year, month - 1, day));

                            if (transfer.fromSectionId === section.id) {
                              return !isAfterTransfer;
                            }

                            if (transfer.toSectionId === section.id) {
                              return isAfterTransfer;
                            }

                            return true;
                          });
                      }
                      const isReplacement =
                        sectionReplacements?.has(day) ?? false;
                      if (
                        status === AttendanceStatus.PRESENT &&
                        isReplacement
                      ) {
                        replacementCount++;
                      }

                      return (
                        <TableCell
                          key={day}
                          className={`text-center px-1 border-x ${
                            isReplacement
                              ? "bg-purple-50 dark:bg-purple-950/30"
                              : hasTimetable
                                ? "dark:bg-cyan-900/60 bg-cyan-900/10"
                                : ""
                          }`}
                        >
                          <span
                            className={`text-xs font-medium ${
                              status === AttendanceStatus.PRESENT &&
                              isReplacement
                                ? "text-purple-600 dark:text-purple-400"
                                : status === "PRESENT"
                                  ? "text-green-600 dark:text-green-400"
                                  : status === "ABSENT"
                                    ? "text-red-600 dark:text-red-400"
                                    : status === "LATE"
                                      ? "text-yellow-600 dark:text-yellow-400"
                                      : status === "LEAVE"
                                        ? "text-blue-600 dark:text-blue-400"
                                        : "text-muted-foreground"
                            }`}
                          >
                            {status
                              ? getStatusLabel(status, isReplacement)
                              : "-"}
                          </span>
                        </TableCell>
                      );
                    })}
                    <TableCell className="text-center font-bold border text-green-600 dark:text-green-400">
                      {presentCount}
                    </TableCell>
                    <TableCell className="text-center font-bold border text-red-600 dark:text-red-400">
                      {absentCount}
                    </TableCell>
                    <TableCell className="text-center font-bold border text-yellow-600 dark:text-yellow-400">
                      {lateCount}
                    </TableCell>
                    <TableCell className="text-center font-bold border text-blue-600 dark:text-blue-400">
                      {leaveCount}
                    </TableCell>
                    <TableCell className="text-center font-bold border text-purple-600 dark:text-purple-400">
                      {replacementCount}
                    </TableCell>
                  </TableRow>
                );
              })
            )}
          </TableBody>
        </Table>
      </div>

      <div className="flex gap-4 text-sm text-muted-foreground mt-4">
        <span>
          <strong className="text-green-600 dark:text-green-400">P:</strong>{" "}
          Present
        </span>
        <span>
          <strong className="text-red-600 dark:text-red-400">A:</strong> Absent
        </span>
        <span>
          <strong className="text-yellow-600 dark:text-yellow-400">L:</strong>{" "}
          Late
        </span>
        <span>
          <strong className="text-blue-600 dark:text-blue-400">V:</strong> Leave
        </span>
        <span>
          <strong className="text-purple-600 dark:text-purple-400">R:</strong>{" "}
          Replacement
        </span>
      </div>
    </div>
  );
}
