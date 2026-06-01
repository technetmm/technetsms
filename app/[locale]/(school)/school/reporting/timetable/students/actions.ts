"use server";

import { getLocale } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { APP_TIME_ZONE, getAppStartOfDayUtc } from "@/lib/app-time";
import { resolveEffectiveTimeZone } from "@/lib/time-zone";
import { activeTimetableWhereForDate } from "@/lib/timetable-effective";
import { buildExcelBuffer } from "@/lib/export/excel";
import { buildSimpleTablePdfBuffer } from "@/lib/export/pdf";
import {
  buildTimetableGridRows,
  timetableExcelRows,
  timetableHeaders,
  timetablePdfRows,
} from "@/lib/export/timetable";

type ExportState = {
  status: "idle" | "success" | "error";
  message?: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
  base64?: string;
};

function exportStamp(prefix: string) {
  return `${prefix}-${new Date().toISOString().replace(/[:.]/g, "-")}`;
}

async function getStudentTimetableExportData(studentId: string) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  if (!studentId) {
    return { error: "Student id is required." };
  }

  const [student, slots] = await Promise.all([
    prisma.student.findFirst({
      where: { id: studentId, schoolId },
      select: { name: true },
    }),
    prisma.timetable.findMany({
      where: {
        schoolId,
        ...activeTimetableWhereForDate(getAppStartOfDayUtc()),
        section: {
          enrollments: {
            some: {
              studentId,
              status: "ACTIVE",
            },
          },
        },
      },
      orderBy: [{ startTime: "asc" }, { endTime: "asc" }, { dayOfWeek: "asc" }],
      select: {
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        staff: { select: { name: true } },
        section: {
          select: {
            name: true,
            class: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  if (!student) {
    return { error: "Student not found." };
  }

  return { student, slots };
}

export async function exportStudentTimetableToExcel(
  studentId: string,
  timeZone?: string,
): Promise<ExportState> {
  const locale = await getLocale();
  const data = await getStudentTimetableExportData(studentId);

  if ("error" in data) {
    return { status: "error", message: data.error };
  }

  const exportTimeZone = resolveEffectiveTimeZone(timeZone);
  const gridRows = buildTimetableGridRows(data.slots, {
    includeStaffName: true,
    sourceTimeZone: APP_TIME_ZONE,
    targetTimeZone: exportTimeZone,
  });
  const buffer = await buildExcelBuffer({
    sheetName: "Timetable",
    headers: timetableHeaders(),
    rows: timetableExcelRows(gridRows, locale),
  });

  const fileName = `${exportStamp(`student-timetable-${studentId}`)}.xlsx`;
  const base64 = Buffer.from(buffer).toString("base64");
  return {
    status: "success",
    fileName,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    base64,
  };
}

export async function exportStudentTimetableToPdf(
  studentId: string,
  timeZone?: string,
): Promise<ExportState> {
  const locale = await getLocale();
  const data = await getStudentTimetableExportData(studentId);

  if ("error" in data) {
    return { status: "error", message: data.error };
  }

  const exportTimeZone = resolveEffectiveTimeZone(timeZone);
  const gridRows = buildTimetableGridRows(data.slots, {
    includeStaffName: true,
    sourceTimeZone: APP_TIME_ZONE,
    targetTimeZone: exportTimeZone,
  });
  const buffer = await buildSimpleTablePdfBuffer({
    locale,
    title: `Timetable - ${data.student.name}`,
    subtitle: `Generated ${new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date())}`,
    headers: timetableHeaders(),
    rows: timetablePdfRows(gridRows, locale),
  });

  const fileName = `${exportStamp(`student-timetable-${studentId}`)}.pdf`;
  const base64 = Buffer.from(buffer).toString("base64");
  return {
    status: "success",
    fileName,
    mimeType: "application/pdf",
    base64,
  };
}
