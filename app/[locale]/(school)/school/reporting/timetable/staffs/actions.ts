"use server";

import { getLocale } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { APP_TIME_ZONE, getAppStartOfDayUtc } from "@/lib/app-time";
import { resolveEffectiveTimeZone } from "@/lib/time-zone";
import { activeTimetableWhereForDate } from "@/lib/timetable-effective";
import { buildExcelBuffer } from "@/lib/export/excel";
import { buildSimpleTablePdfBuffer } from "@/lib/export/pdf";
import { Gender } from "@/app/generated/prisma/enums";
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

async function getStaffTimetableExportData(staffId: string, sectionId?: string) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  if (!staffId) {
    return { error: "Staff id is required." };
  }

  const [staff, slots] = await Promise.all([
    prisma.staff.findFirst({
      where: { id: staffId, schoolId },
      select: { name: true, gender: true },
    }),
    prisma.timetable.findMany({
      where: {
        schoolId,
        staffId,
        ...activeTimetableWhereForDate(getAppStartOfDayUtc()),
        ...(sectionId ? { sectionId } : {}),
      },
      orderBy: [{ startTime: "asc" }, { endTime: "asc" }, { dayOfWeek: "asc" }],
      select: {
        dayOfWeek: true,
        startTime: true,
        endTime: true,
        section: {
          select: {
            name: true,
            class: { select: { name: true } },
          },
        },
      },
    }),
  ]);

  if (!staff) {
    return { error: "Staff not found." };
  }

  return { staff, slots };
}

export async function exportStaffTimetableToExcel(
  staffId: string,
  sectionId?: string,
  timeZone?: string,
): Promise<ExportState> {
  const locale = await getLocale();
  const data = await getStaffTimetableExportData(staffId, sectionId);

  if ("error" in data) {
    return { status: "error", message: data.error };
  }

  const exportTimeZone = resolveEffectiveTimeZone(timeZone);
  const gridRows = buildTimetableGridRows(data.slots, {
    sourceTimeZone: APP_TIME_ZONE,
    targetTimeZone: exportTimeZone,
  });
  const buffer = await buildExcelBuffer({
    sheetName: "Timetable",
    headers: timetableHeaders(),
    rows: timetableExcelRows(gridRows, locale),
  });

  const fileName = `${exportStamp(`staff-timetable-${staffId}`)}.xlsx`;
  const base64 = Buffer.from(buffer).toString("base64");
  return {
    status: "success",
    fileName,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    base64,
  };
}

export async function exportStaffTimetableToPdf(
  staffId: string,
  sectionId?: string,
  timeZone?: string,
): Promise<ExportState> {
  const locale = await getLocale();
  const data = await getStaffTimetableExportData(staffId, sectionId);

  if ("error" in data) {
    return { status: "error", message: data.error };
  }

  const exportTimeZone = resolveEffectiveTimeZone(timeZone);
  const gridRows = buildTimetableGridRows(data.slots, {
    sourceTimeZone: APP_TIME_ZONE,
    targetTimeZone: exportTimeZone,
  });
  const buffer = await buildSimpleTablePdfBuffer({
    locale,
    title: `Timetable - ${data.staff.gender === Gender.MALE ? "Sir." : "Tr."} ${data.staff.name}`,
    subtitle: `Generated ${new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date())}`,
    headers: timetableHeaders(),
    rows: timetablePdfRows(gridRows, locale),
  });

  const fileName = `${exportStamp(`staff-timetable-${staffId}`)}.pdf`;
  const base64 = Buffer.from(buffer).toString("base64");
  return {
    status: "success",
    fileName,
    mimeType: "application/pdf",
    base64,
  };
}
