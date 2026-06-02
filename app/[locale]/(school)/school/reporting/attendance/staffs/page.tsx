import { requireSchoolAdminAccess } from "@/lib/rbac";
import { PageHeader } from "@/components/shared/page-header";
import { getTranslations } from "next-intl/server";
import { MonthYearFilter } from "@/components/reporting/month-year-filter";
import { StaffFilter } from "@/components/reporting/staff-filter";
import { prisma } from "@/lib/prisma";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { ExportStaffAttendanceButton } from "./export-button";
import { AttendanceStatus, DayOfWeek } from "@/app/generated/prisma/enums";
import {
  buildTimetableDateMap,
  timetableOverlapsDateRangeWhere,
} from "@/lib/timetable-effective";
import { getDayOfWeekAbbreviation } from "@/lib/formatter";
import { cn } from "@/lib/utils";

export default async function StaffAttendanceReportPage({
  searchParams,
}: {
  searchParams: Promise<{ month?: string; year?: string; staffId?: string }>;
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

  const staffList = await prisma.staff.findMany({
    where: {
      schoolId: user.schoolId!,
      OR: [
        { sections: { some: {} } },
        { timetables: { some: { schoolId: user.schoolId! } } },
        { attendanceLogs: { some: { schoolId: user.schoolId! } } },
        { scheduledClassSessions: { some: { schoolId: user.schoolId! } } },
        { actualClassSessions: { some: { schoolId: user.schoolId! } } },
      ],
    },
    orderBy: { name: "asc" },
    select: { id: true, name: true },
  });

  const staffId =
    params.staffId || (staffList.length > 0 ? staffList[0].id : undefined);

  let sections: { id: string; name: string; className: string }[] = [];
  let staffName = "";
  let attendanceRecords: any[] = [];
  let timetables: {
    sectionId: string;
    dayOfWeek: DayOfWeek;
    effectiveFrom: Date | null;
    effectiveTo: Date | null;
  }[] = [];
  let replacementClasses: any[] = [];

  if (staffId) {
    const staffInfo = await prisma.staff.findUnique({
      where: { id: staffId },
      select: { name: true },
    });

    if (staffInfo) {
      staffName = staffInfo.name;

      // 1. Currently assigned sections
      const assignedSections = await prisma.section.findMany({
        where: {
          schoolId: user.schoolId!,
          staffMappings: { some: { staffId } },
        },
        include: { class: true },
      });

      // 2. Sections from timetables in the date range
      const timetableSections = await prisma.section.findMany({
        where: {
          schoolId: user.schoolId!,
          timetables: {
            some: {
              staffId,
              ...timetableOverlapsDateRangeWhere(startDate, endDate),
            },
          },
        },
        include: { class: true },
      });

      // 3. Sections from attendance records in the date range
      const attendanceSections = await prisma.section.findMany({
        where: {
          schoolId: user.schoolId!,
          staffAttendance: {
            some: {
              staffId,
              date: { gte: startDate, lte: endDate },
            },
          },
        },
        include: { class: true },
      });

      // 4. Sections from replacement classes in the date range
      const replacementSections = await prisma.section.findMany({
        where: {
          schoolId: user.schoolId!,
          replacementClasses: {
            some: {
              staffId,
              replacementDate: { gte: startDate, lte: endDate },
            },
          },
        },
        include: { class: true },
      });

      // 5. Sections from class sessions in the date range
      const classSessionSections = await prisma.section.findMany({
        where: {
          schoolId: user.schoolId!,
          classSessions: {
            some: {
              OR: [
                { scheduledStaffId: staffId },
                { actualStaffId: staffId },
              ],
              sessionDate: { gte: startDate, lte: endDate },
            },
          },
        },
        include: { class: true },
      });

      const allSectionsMap = new Map<string, { id: string; name: string; className: string }>();
      const addSection = (sec: any) => {
        allSectionsMap.set(sec.id, {
          id: sec.id,
          name: sec.name,
          className: sec.class.name,
        });
      };

      assignedSections.forEach(addSection);
      timetableSections.forEach(addSection);
      attendanceSections.forEach(addSection);
      replacementSections.forEach(addSection);
      classSessionSections.forEach(addSection);

      sections = Array.from(allSectionsMap.values()).sort((a, b) => {
        const classCompare = a.className.localeCompare(b.className);
        if (classCompare !== 0) return classCompare;
        return a.name.localeCompare(b.name);
      });
    }

    attendanceRecords = await prisma.staffAttendance.findMany({
      where: {
        schoolId: user.schoolId!,
        staffId: staffId,
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
    });

    timetables = await prisma.timetable.findMany({
      where: {
        schoolId: user.schoolId!,
        staffId: staffId,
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
        staffId: staffId,
        replacementDate: {
          gte: startDate,
          lte: endDate,
        },
      },
      select: {
        id: true,
        sectionId: true,
        replacementDate: true,
      },
    });
  }

  // Group attendance by sectionId -> date (day of month) -> status
  const attendanceMap: Record<string, Record<number, string>> = {};
  attendanceRecords.forEach((record) => {
    const day = record.date.getUTCDate();
    if (!attendanceMap[record.sectionId]) {
      attendanceMap[record.sectionId] = {};
    }
    attendanceMap[record.sectionId][day] = record.status;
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
        title={t("reports.staffAttendance.title")}
        description={t("reports.staffAttendance.description")}
      />

      <div className="flex items-center justify-between mb-4">
        <div className="flex items-center gap-4">
          <StaffFilter staffList={staffList} defaultStaffId={staffId} />
          <MonthYearFilter
            defaultMonth={currentMonth}
            defaultYear={currentYear}
          />
        </div>
        {staffId && sections.length > 0 && (
          <ExportStaffAttendanceButton
            staffName={staffName}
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
            {!staffId ? (
              <TableRow>
                <TableCell
                  colSpan={daysInMonth + 5}
                  className="text-center py-8 text-muted-foreground"
                >
                  Please select a staff member.
                </TableCell>
              </TableRow>
            ) : sections.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={daysInMonth + 5}
                  className="text-center py-8 text-muted-foreground"
                >
                  This staff member is not assigned to any sections.
                </TableCell>
              </TableRow>
            ) : (
              sections.map((section) => {
                let presentCount = 0;
                let absentCount = 0;
                let lateCount = 0;
                let leaveCount = 0;
                let replacementCount = 0;

                const sectionRecords = attendanceMap[section.id] || {};
                const sectionReplacements = replacementMap[section.id];

                return (
                  <TableRow key={section.id}>
                    <TableCell className="sticky left-0 bg-background font-medium z-10 shadow-[1px_0_0_0_#e5e7eb] dark:shadow-[1px_0_0_0_#1f2937]">
                      {section.className} - {section.name}
                    </TableCell>
                    {daysArray.map((day) => {
                      const status = sectionRecords[day];
                      if (status === "PRESENT") presentCount++;
                      if (status === "ABSENT") absentCount++;
                      if (status === "LATE") lateCount++;
                      if (status === "LEAVE") leaveCount++;

                      const hasTimetable = timetableMap[section.id]?.has(day);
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
