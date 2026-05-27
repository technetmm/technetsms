"use client";

import { useCallback, useEffect, useState } from "react";
import { AttendanceStatus, DayOfWeek } from "@/app/generated/prisma/enums";
import { getTeacherAttendance } from "@/app/[locale]/(teacher)/teacher/actions";
import { buildTimetableDateMap } from "@/lib/timetable-effective";
import { getDayOfWeekAbbreviation } from "@/lib/formatter";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Calendar,
  CheckCircle,
  Clock,
  Repeat,
  TrendingUp,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";

type TeacherAttendanceData = {
  attendanceList: Array<{
    id: string;
    date: Date;
    status: AttendanceStatus;
    remark?: string | null;
    section: {
      id: string;
      name: string;
      class: {
        name: string;
      };
    };
  }>;
  sections: Array<{
    id: string;
    name: string;
    className: string;
  }>;
  timetables: Array<{
    sectionId: string;
    dayOfWeek: DayOfWeek;
    effectiveFrom: Date | string | null;
    effectiveTo: Date | string | null;
  }>;
  replacementClasses: Array<{
    id: string;
    sectionId: string;
    replacementDate: Date;
  }>;
  stats: Record<string, number>;
  month: number;
  year: number;
  timeZone: string;
};

function toYmd(date: Date | string) {
  return new Date(date).toISOString().slice(0, 10);
}

function attendanceSlotKey(sectionId: string, date: Date | string) {
  return `${sectionId}:${toYmd(date)}`;
}

export default function TeacherAttendancePage() {
  const [attendanceData, setAttendanceData] =
    useState<TeacherAttendanceData | null>(null);
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

  const fetchAttendance = useCallback(async () => {
    setLoading(true);
    try {
      const data = await getTeacherAttendance(selectedMonth, selectedYear);
      setAttendanceData(data as TeacherAttendanceData);
    } finally {
      setLoading(false);
    }
  }, [selectedMonth, selectedYear]);

  useEffect(() => {
    fetchAttendance();
  }, [fetchAttendance]);

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Attendance</h1>
        <div className="grid gap-4 md:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardHeader className="pb-2">
                <div className="h-4 w-3/4 rounded bg-muted"></div>
              </CardHeader>
              <CardContent>
                <div className="h-8 w-1/2 rounded bg-muted"></div>
              </CardContent>
            </Card>
          ))}
        </div>
      </div>
    );
  }

  if (!attendanceData) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Teacher Attendance</CardTitle>
        </CardHeader>
        <CardContent>
          Your teacher profile is not linked yet. Please contact your school
          admin.
        </CardContent>
      </Card>
    );
  }

  const { attendanceList, stats } = attendanceData;
  const { sections, timetables, replacementClasses } = attendanceData;

  const replacementSlotKeys = new Set(
    replacementClasses.map((replacement) =>
      attendanceSlotKey(replacement.sectionId, replacement.replacementDate),
    ),
  );
  const replacementAttendanceLogs = new Map(
    attendanceList
      .filter((attendance) =>
        replacementSlotKeys.has(
          attendanceSlotKey(attendance.section.id, attendance.date),
        ),
      )
      .map((attendance) => [
        attendanceSlotKey(attendance.section.id, attendance.date),
        attendance,
      ]),
  );
  const regularAttendanceList = attendanceList.filter(
    (attendance) =>
      !replacementSlotKeys.has(
        attendanceSlotKey(attendance.section.id, attendance.date),
      ),
  );
  const totalPresent =
    regularAttendanceList.filter(
      (attendance) => attendance.status === AttendanceStatus.PRESENT,
    ).length +
    replacementClasses.filter(
      (replacement) =>
        replacementAttendanceLogs.get(
          attendanceSlotKey(replacement.sectionId, replacement.replacementDate),
        )?.status === AttendanceStatus.PRESENT,
    ).length;
  const totalAbsent = stats.ABSENT || 0;
  const totalLate = stats.LATE || 0;
  const totalLeave = stats.LEAVE || 0;
  const totalClasses = regularAttendanceList.length + replacementClasses.length;
  const attendanceRate =
    totalClasses > 0 ? (totalPresent / totalClasses) * 100 : 0;

  const getStatusLabel = (status: string, hasTimetable: boolean) => {
    if (!status) return "-";
    if (status === "PRESENT" && !hasTimetable) return "R";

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

  const attendanceMap: Record<string, Record<number, AttendanceStatus>> = {};
  attendanceList.forEach((record) => {
    const day = new Date(record.date).getUTCDate();
    attendanceMap[record.section.id] ??= {};
    attendanceMap[record.section.id][day] = record.status;
  });

  const replacementMap: Record<string, Set<number>> = {};
  replacementClasses.forEach((replacement) => {
    const day = new Date(replacement.replacementDate).getUTCDate();
    replacementMap[replacement.sectionId] ??= new Set();
    replacementMap[replacement.sectionId].add(day);
  });

  const daysInMonth = new Date(
    Date.UTC(selectedYear, selectedMonth, 0),
  ).getUTCDate();
  const daysArray = Array.from({ length: daysInMonth }, (_, i) => i + 1);
  const timetableMap = buildTimetableDateMap(
    timetables.map((timetable) => ({
      ...timetable,
      effectiveFrom: timetable.effectiveFrom
        ? new Date(timetable.effectiveFrom)
        : null,
      effectiveTo: timetable.effectiveTo
        ? new Date(timetable.effectiveTo)
        : null,
    })),
    { daysArray, month: selectedMonth, year: selectedYear },
  );
  const currentDate = new Date();
  const today =
    selectedMonth === currentDate.getMonth() + 1 &&
    selectedYear === currentDate.getFullYear()
      ? currentDate.getDate()
      : null;

  const months = [
    "January",
    "February",
    "March",
    "April",
    "May",
    "June",
    "July",
    "August",
    "September",
    "October",
    "November",
    "December",
  ];

  const years = Array.from(
    { length: 5 },
    (_, i) => new Date().getFullYear() - i,
  );

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Attendance</h1>
        <div className="flex items-center gap-2">
          <Select
            value={selectedMonth.toString()}
            onValueChange={(value) => setSelectedMonth(parseInt(value, 10))}
          >
            <SelectTrigger className="w-32">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {months.map((month, index) => (
                <SelectItem key={month} value={(index + 1).toString()}>
                  {month}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select
            value={selectedYear.toString()}
            onValueChange={(value) => setSelectedYear(parseInt(value, 10))}
          >
            <SelectTrigger className="w-24">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {years.map((year) => (
                <SelectItem key={year} value={year.toString()}>
                  {year}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-6">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Attendance Rate
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {attendanceRate.toFixed(1)}%
            </div>
            <p className="text-xs text-muted-foreground">
              {totalPresent} present out of {totalClasses} classes
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Present</CardTitle>
            <CheckCircle className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {totalPresent}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Absent</CardTitle>
            <XCircle className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{totalAbsent}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Late</CardTitle>
            <Clock className="h-4 w-4 text-yellow-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-yellow-600">
              {totalLate}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">On Leave</CardTitle>
            <Calendar className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{totalLeave}</div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Replacement</CardTitle>
            <Repeat className="h-4 w-4 text-purple-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-purple-600">
              {replacementClasses.length}
            </div>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Attendance History</CardTitle>
        </CardHeader>
        <CardContent>
          {sections.length === 0 ? (
            <p className="text-muted-foreground">No assigned sections found.</p>
          ) : (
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
                          {day}/
                          {getDayOfWeekAbbreviation(
                            day,
                            selectedMonth,
                            selectedYear,
                          )}
                        </span>
                      </TableHead>
                    ))}
                    <TableHead className="text-center min-w-15">
                      Present
                    </TableHead>
                    <TableHead className="text-center min-w-15">
                      Absent
                    </TableHead>
                    <TableHead className="text-center min-w-15">Late</TableHead>
                    <TableHead className="text-center min-w-15">
                      Leave
                    </TableHead>
                    <TableHead className="text-center min-w-15">
                      Replacement
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {sections.map((section) => {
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
                          if (status === AttendanceStatus.PRESENT) {
                            presentCount++;
                          }
                          if (status === AttendanceStatus.ABSENT) absentCount++;
                          if (status === AttendanceStatus.LATE) lateCount++;
                          if (status === AttendanceStatus.LEAVE) leaveCount++;

                          const hasTimetable =
                            timetableMap[section.id]?.has(day);
                          const isReplacement =
                            sectionReplacements?.has(day) ?? false;
                          if (
                            status === AttendanceStatus.PRESENT &&
                            !hasTimetable &&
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
                                  !hasTimetable &&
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
                                  ? getStatusLabel(
                                      status,
                                      hasTimetable && !isReplacement,
                                    )
                                  : "-"}
                              </span>
                            </TableCell>
                          );
                        })}
                        <TableCell className="text-center font-bold text-green-600 dark:text-green-400">
                          {presentCount}
                        </TableCell>
                        <TableCell className="text-center font-bold text-red-600 dark:text-red-400">
                          {absentCount}
                        </TableCell>
                        <TableCell className="text-center font-bold text-yellow-600 dark:text-yellow-400">
                          {lateCount}
                        </TableCell>
                        <TableCell className="text-center font-bold text-blue-600 dark:text-blue-400">
                          {leaveCount}
                        </TableCell>
                        <TableCell className="text-center font-bold text-purple-600 dark:text-purple-400">
                          {replacementCount}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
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
          Replacement attendance
        </span>
      </div>
    </div>
  );
}
