"use client";

import { useState, useEffect } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Calendar,
  TrendingUp,
  CheckCircle,
  XCircle,
  Clock,
} from "lucide-react";
import { getStudentAttendance } from "@/app/[locale]/(student)/student/actions";
import { formatDate } from "@/lib/timezone";

interface AttendanceData {
  attendanceList: Array<{
    id: string;
    date: Date;
    status: "PRESENT" | "ABSENT" | "LATE" | "LEAVE";
    remark?: string;
    enrollment: {
      section: {
        class: {
          name: string;
        };
        name: string;
      };
    };
  }>;
  stats: Record<string, number>;
  month: number;
  year: number;
  timeZone: string;
}

export default function StudentAttendancePage() {
  const [attendanceData, setAttendanceData] = useState<AttendanceData | null>(
    null,
  );
  const [loading, setLoading] = useState(true);
  const [selectedMonth, setSelectedMonth] = useState(new Date().getMonth() + 1);
  const [selectedYear, setSelectedYear] = useState(new Date().getFullYear());

  useEffect(() => {
    fetchAttendance();
  }, [selectedMonth, selectedYear]);

  const fetchAttendance = async () => {
    setLoading(true);
    try {
      const data = await getStudentAttendance(selectedMonth, selectedYear);
      setAttendanceData(data as AttendanceData);
    } catch (error) {
      console.error("Failed to fetch attendance:", error);
    } finally {
      setLoading(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6">
        <h1 className="text-2xl font-semibold">Attendance</h1>
        <div className="grid gap-4 md:grid-cols-4">
          {[...Array(4)].map((_, i) => (
            <Card key={i} className="animate-pulse">
              <CardHeader className="pb-2">
                <div className="h-4 bg-muted rounded w-3/4"></div>
              </CardHeader>
              <CardContent>
                <div className="h-8 bg-muted rounded w-1/2"></div>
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
          <CardTitle>Student Attendance</CardTitle>
        </CardHeader>
        <CardContent>
          Your student profile is not linked yet. Please contact your school
          admin.
        </CardContent>
      </Card>
    );
  }

  const { attendanceList, stats, timeZone } = attendanceData;

  const totalPresent = stats.PRESENT || 0;
  const totalAbsent = stats.ABSENT || 0;
  const totalLate = stats.LATE || 0;
  const totalLeave = stats.LEAVE || 0;
  const totalClasses = totalPresent + totalAbsent + totalLate + totalLeave;
  const attendanceRate =
    totalClasses > 0 ? Math.round((totalPresent / totalClasses) * 100) : 0;

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "PRESENT":
        return <CheckCircle className="h-4 w-4 text-green-600" />;
      case "ABSENT":
        return <XCircle className="h-4 w-4 text-red-600" />;
      case "LATE":
        return <Clock className="h-4 w-4 text-yellow-600" />;
      case "LEAVE":
        return <Calendar className="h-4 w-4 text-blue-600" />;
      default:
        return null;
    }
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "PRESENT":
        return "bg-green-100 text-green-800 border-green-200";
      case "ABSENT":
        return "bg-red-100 text-red-800 border-red-200";
      case "LATE":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "LEAVE":
        return "bg-blue-100 text-blue-800 border-blue-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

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
            onValueChange={(value) => setSelectedMonth(parseInt(value))}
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
            onValueChange={(value) => setSelectedYear(parseInt(value))}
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
          <div className="text-sm text-muted-foreground">
            Timezone: {timeZone}
          </div>
        </div>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-5">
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
            <CardTitle className="text-sm font-medium">Present</CardTitle>
            <CheckCircle className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {totalPresent}
            </div>
            <p className="text-xs text-muted-foreground">
              {totalClasses > 0
                ? Math.round((totalPresent / totalClasses) * 100)
                : 0}
              % of total
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Absent</CardTitle>
            <XCircle className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">{totalAbsent}</div>
            <p className="text-xs text-muted-foreground">
              {totalClasses > 0
                ? Math.round((totalAbsent / totalClasses) * 100)
                : 0}
              % of total
            </p>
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
            <p className="text-xs text-muted-foreground">
              {totalClasses > 0
                ? Math.round((totalLate / totalClasses) * 100)
                : 0}
              % of total
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">On Leave</CardTitle>
            <Calendar className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">{totalLeave}</div>
            <p className="text-xs text-muted-foreground">
              {totalClasses > 0
                ? Math.round((totalLeave / totalClasses) * 100)
                : 0}
              % of total
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Attendance Chart */}
      <Card>
        <CardHeader>
          <CardTitle>Monthly Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="flex items-center gap-4">
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 bg-green-500 rounded-full"></div>
                <span className="text-sm">Present ({totalPresent})</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 bg-red-500 rounded-full"></div>
                <span className="text-sm">Absent ({totalAbsent})</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 bg-yellow-500 rounded-full"></div>
                <span className="text-sm">Late ({totalLate})</span>
              </div>
              <div className="flex items-center gap-2">
                <div className="w-3 h-3 bg-blue-500 rounded-full"></div>
                <span className="text-sm">Leave ({totalLeave})</span>
              </div>
            </div>

            {/* Simple bar chart */}
            <div className="flex h-8 items-center gap-1">
              {totalClasses > 0 && (
                <>
                  <div
                    className="bg-green-500 rounded-sm"
                    style={{ width: `${(totalPresent / totalClasses) * 100}%` }}
                    title={`Present: ${totalPresent}`}
                  ></div>
                  <div
                    className="bg-red-500 rounded-sm"
                    style={{ width: `${(totalAbsent / totalClasses) * 100}%` }}
                    title={`Absent: ${totalAbsent}`}
                  ></div>
                  <div
                    className="bg-yellow-500 rounded-sm"
                    style={{ width: `${(totalLate / totalClasses) * 100}%` }}
                    title={`Late: ${totalLate}`}
                  ></div>
                  <div
                    className="bg-blue-500 rounded-sm"
                    style={{ width: `${(totalLeave / totalClasses) * 100}%` }}
                    title={`Leave: ${totalLeave}`}
                  ></div>
                </>
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Daily Attendance List */}
      <Card>
        <CardHeader>
          <CardTitle>Daily Attendance</CardTitle>
        </CardHeader>
        <CardContent>
          {attendanceList.length === 0 ? (
            <p className="text-muted-foreground">
              No attendance records for this month
            </p>
          ) : (
            <div className="space-y-2">
              {attendanceList.map((attendance) => (
                <div
                  key={attendance.id}
                  className="flex items-center justify-between p-3 rounded-lg border"
                >
                  <div className="flex items-center gap-3">
                    <div className="text-sm">
                      <div className="font-medium">
                        {attendance.enrollment.section.class.name} -{" "}
                        {attendance.enrollment.section.name}
                      </div>
                      <div className="text-muted-foreground">
                        {formatDate(attendance.date, timeZone)}
                      </div>
                      {attendance.remark && (
                        <div className="text-sm text-muted-foreground mt-1">
                          Note: {attendance.remark}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {getStatusIcon(attendance.status)}
                    <Badge className={getStatusColor(attendance.status)}>
                      {attendance.status}
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Summary */}
      <Card>
        <CardHeader>
          <CardTitle>
            Summary for {months[selectedMonth - 1]} {selectedYear}
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <div className="flex justify-between">
                <span>Total Classes:</span>
                <span className="font-medium">{totalClasses}</span>
              </div>
              <div className="flex justify-between">
                <span>Classes Attended:</span>
                <span className="font-medium text-green-600">
                  {totalPresent}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Classes Missed:</span>
                <span className="font-medium text-red-600">{totalAbsent}</span>
              </div>
            </div>
            <div className="space-y-2">
              <div className="flex justify-between">
                <span>Late Arrivals:</span>
                <span className="font-medium text-yellow-600">{totalLate}</span>
              </div>
              <div className="flex justify-between">
                <span>Days on Leave:</span>
                <span className="font-medium text-blue-600">{totalLeave}</span>
              </div>
              <div className="flex justify-between">
                <span>Attendance Rate:</span>
                <span className="font-medium">{attendanceRate}%</span>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
