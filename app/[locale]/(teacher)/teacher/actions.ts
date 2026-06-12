"use server";

import { AttendanceStatus, EnrollmentStatus, UserRole } from "@/app/generated/prisma/enums";
import { prisma } from "@/lib/prisma";
import { requireRole } from "@/lib/permissions";
import { paginateQuery } from "@/lib/pagination";
import { containsInsensitive } from "@/lib/table-filters";
import {
  createTimetableNowContext,
  getTimetableSlotState,
} from "@/lib/timetable-highlight";
import { APP_TIME_ZONE, getAppStartOfDayUtc } from "@/lib/app-time";
import { resolveEffectiveTimeZone } from "@/lib/time-zone";
import { emptyToNull, formDataToObject } from "@/lib/form-utils";
import { revalidateLocalizedPath } from "@/lib/revalidate";
import {
  teacherAttendanceSchema,
  enrollmentProgressSchema,
  attendanceUpdateSchema,
} from "@/lib/validators";
import { buildExcelBuffer } from "@/lib/export/excel";
import { buildSimpleTablePdfBuffer } from "@/lib/export/pdf";
import {
  buildTimetableGridRows,
  timetableExcelRows,
  timetableHeaders,
  timetablePdfRows,
} from "@/lib/export/timetable";
import { getLocale } from "next-intl/server";
import { replacementClassCreateSchema } from "@/lib/validators";
import {
  getAttendanceClassStateForSectionOnDate,
  toUtcMidnight,
} from "@/lib/attendance-schedule";
import { createClassActionRequest } from "@/lib/class-action-request";
import { ClassActionType } from "@/app/generated/prisma/enums";
import {
  activeTimetableWhereForDate,
  timetableOverlapsDateRangeWhere,
} from "@/lib/timetable-effective";

export type TeacherActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  msgID?: number;
};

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

export type TeacherTimetableFilters = {
  q?: string;
  dayOfWeek?: "MON" | "TUE" | "WED" | "THU" | "FRI" | "SAT" | "SUN";
};

export type TeacherAttendanceFilters = {
  q?: string;
  studentId?: string;
  sectionId?: string;
  status?: "PRESENT" | "ABSENT" | "LATE" | "LEAVE";
  date?: Date;
  dateFrom?: Date;
  dateTo?: Date;
};

export type TeacherStudentFilters = {
  q?: string;
  sectionId?: string;
  status?: EnrollmentStatus;
};

type TeacherScope = {
  schoolId: string;
  userId: string;
  staffId: string | null;
  staffName: string | null;
  timeZone: string;
};

async function getTeacherScope(): Promise<TeacherScope> {
  const session = await requireRole([UserRole.TEACHER]);
  const schoolId = session.user.schoolId;
  if (!schoolId) {
    return {
      schoolId: "",
      userId: session.user.id,
      staffId: null,
      staffName: null,
      timeZone: APP_TIME_ZONE,
    };
  }

  const [staffProfile, userProfile] = await Promise.all([
    prisma.staff.findFirst({
      where: { userId: session.user.id, schoolId },
      select: { id: true, name: true },
    }),
    prisma.user.findUnique({
      where: { id: session.user.id },
      select: { timeZone: true },
    }),
  ]);

  return {
    schoolId,
    userId: session.user.id,
    staffId: staffProfile?.id ?? null,
    staffName: staffProfile?.name ?? null,
    timeZone: resolveEffectiveTimeZone(userProfile?.timeZone),
  };
}

export async function requireTeacherAccess() {
  return getTeacherScope();
}

export async function getTeacherSections() {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId) return [];
  const nowContext = createTimetableNowContext(new Date(), scope.timeZone);

  const sections = await prisma.sectionStaff.findMany({
    where: {
      staffId: scope.staffId,
      section: { schoolId: scope.schoolId },
    },
    orderBy: [
      { section: { class: { name: "asc" } } },
      { section: { name: "asc" } },
    ],
    select: {
      section: {
        select: {
          id: true,
          name: true,
          room: true,
          capacity: true,
          meetingLink: true,
          class: { select: { name: true } },
          enrollments: {
            where: { status: "ACTIVE" },
            select: { id: true },
          },
          timetables: {
            where: { dayOfWeek: nowContext.dayOfWeek },
            select: {
              dayOfWeek: true,
              startTime: true,
              endTime: true,
            },
          },
        },
      },
    },
  });

  return sections.map((item) => {
    return {
      id: item.section.id,
      name: item.section.name,
      room: item.section.room,
      capacity: item.section.capacity,
      meetingLink: item.section.meetingLink,
      className: item.section.class.name,
      activeStudents: item.section.enrollments.length,
      isActiveNow: item.section.timetables.some((slot) => {
        return getTimetableSlotState(slot, nowContext) === "active";
      }),
    };
  });
}

export async function getTeacherSectionDetail(sectionId: string) {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId || !sectionId) return null;

  const mapping = await prisma.sectionStaff.findFirst({
    where: {
      staffId: scope.staffId,
      sectionId,
      section: { schoolId: scope.schoolId },
    },
    select: {
      section: {
        select: {
          id: true,
          name: true,
          room: true,
          capacity: true,
          meetingLink: true,
          class: { select: { name: true } },
          timetables: {
            where: {
              OR: [{ effectiveTo: null }, { effectiveTo: { gte: new Date() } }],
            },
            orderBy: [
              { dayOfWeek: "asc" },
              { startTime: "asc" },
              { createdAt: "desc" },
            ],
            select: {
              id: true,
              dayOfWeek: true,
              startTime: true,
              endTime: true,
              room: true,
              staff: { select: { id: true, name: true } },
            },
          },
          enrollments: {
            orderBy: [{ status: "asc" }, { student: { name: "asc" } }],
            select: {
              id: true,
              status: true,
              student: {
                select: {
                  id: true,
                  name: true,
                  phone: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!mapping) return null;

  const section = mapping.section;
  const activeStudents = section.enrollments.filter(
    (row) => row.status === "ACTIVE",
  ).length;

  return {
    id: section.id,
    name: section.name,
    room: section.room,
    capacity: section.capacity,
    meetingLink: section.meetingLink,
    className: section.class.name,
    activeStudents,
    timetable: section.timetables,
    students: section.enrollments,
  };
}

export async function getTeacherTimetable({
  page,
  filters,
}: {
  page: number;
  filters?: TeacherTimetableFilters;
}) {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId) {
    return {
      items: [],
      page,
      pageSize: 10,
      totalCount: 0,
      totalPages: 1,
    };
  }

  const where: Record<string, unknown> = {
    schoolId: scope.schoolId,
    staffId: scope.staffId,
    ...activeTimetableWhereForDate(getAppStartOfDayUtc()),
    ...(filters?.dayOfWeek ? { dayOfWeek: filters.dayOfWeek } : {}),
  };

  if (filters?.q) {
    where.OR = [
      { section: { name: containsInsensitive(filters.q) } },
      { section: { class: { name: containsInsensitive(filters.q) } } },
      { room: containsInsensitive(filters.q) },
    ];
  }

  return paginateQuery({
    page,
    count: () => prisma.timetable.count({ where }),
    query: ({ skip, take }) =>
      prisma.timetable.findMany({
        where,
        orderBy: [
          { dayOfWeek: "asc" },
          { startTime: "asc" },
          { createdAt: "desc" },
        ],
        skip,
        take,
        select: {
          id: true,
          dayOfWeek: true,
          startTime: true,
          endTime: true,
          room: true,
          section: {
            select: {
              id: true,
              name: true,
              meetingLink: true,
              class: { select: { name: true } },
            },
          },
        },
      }),
  });
}

export async function cancelTimetableClassForDateAsTeacher(input: {
  timetableId: string;
  cancelDate: string;
  reason?: string;
}) {
  const scope = await getTeacherScope();

  if (!scope.schoolId || !scope.userId) {
    return {
      status: "error" as const,
      message: "Unauthorized.",
      msgID: Date.now(),
    };
  }

  if (!input.timetableId?.trim()) {
    return {
      status: "error" as const,
      message: "Slot id is required.",
      msgID: Date.now(),
    };
  }

  try {
    await createClassActionRequest(prisma, {
      schoolId: scope.schoolId,
      timetableId: input.timetableId.trim(),
      type: ClassActionType.CANCEL,
      requestedByUserId: scope.userId,
      reason: input.reason,
      cancelDate: new Date(input.cancelDate),
    });
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof Error
          ? error.message
          : "Unable to request cancellation.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/teacher/timetable");
  revalidateLocalizedPath("/teacher/requests");

  return {
    status: "success" as const,
    message: "Class cancellation request submitted to admin for approval.",
    msgID: Date.now(),
  };
}

export async function undoCancelTimetableClassForDateAsTeacher(input: {
  timetableId: string;
  cancelDate: string;
}) {
  const scope = await getTeacherScope();

  if (!scope.schoolId || !scope.userId) {
    return {
      status: "error" as const,
      message: "Unauthorized.",
      msgID: Date.now(),
    };
  }

  if (!input.timetableId?.trim()) {
    return {
      status: "error" as const,
      message: "Slot id is required.",
      msgID: Date.now(),
    };
  }

  try {
    await createClassActionRequest(prisma, {
      schoolId: scope.schoolId,
      timetableId: input.timetableId.trim(),
      type: ClassActionType.UNDO_CANCEL,
      requestedByUserId: scope.userId,
      cancelDate: new Date(input.cancelDate),
    });
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof Error
          ? error.message
          : "Unable to request undo cancellation.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/teacher/timetable");
  revalidateLocalizedPath("/teacher/requests");

  return {
    status: "success" as const,
    message: "Undo cancellation request submitted to admin for approval.",
    msgID: Date.now(),
  };
}

export async function createReplacementClassAsTeacher(input: {
  timetableId: string;
  originalDate: string;
  replacementDate: string;
  startTime: string;
  endTime: string;
  room?: string;
  remark?: string;
}) {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.userId) {
    return {
      status: "error" as const,
      message: "Unauthorized.",
      msgID: Date.now(),
    };
  }

  const parsed = replacementClassCreateSchema.safeParse(input);
  if (!parsed.success) {
    return {
      status: "error" as const,
      message:
        parsed.error.errors[0]?.message ?? "Invalid replacement class input.",
      msgID: Date.now(),
    };
  }

  try {
    await createClassActionRequest(prisma, {
      schoolId: scope.schoolId,
      timetableId: parsed.data.timetableId.trim(),
      type: ClassActionType.REPLACEMENT,
      requestedByUserId: scope.userId,
      originalDate: new Date(parsed.data.originalDate),
      replacementDate: new Date(parsed.data.replacementDate),
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
      room: parsed.data.room || undefined,
      reason: parsed.data.remark || undefined,
    });
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof Error
          ? error.message
          : "Unable to request replacement class.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/teacher/timetable");
  revalidateLocalizedPath("/teacher/requests");
  return {
    status: "success" as const,
    message: "Replacement class request submitted to admin for approval.",
    msgID: Date.now(),
  };
}

export async function deleteReplacementClassAsTeacher(id: string) {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.userId) {
    return {
      status: "error" as const,
      message: "Unauthorized.",
      msgID: Date.now(),
    };
  }

  try {
    // We need to find the timetableId associated with this replacement class
    const replacement = await prisma.replacementClass.findUnique({
      where: { id, schoolId: scope.schoolId },
      select: { timetableId: true },
    });

    if (!replacement) throw new Error("Replacement class not found.");

    await createClassActionRequest(prisma, {
      schoolId: scope.schoolId,
      timetableId: replacement.timetableId,
      type: ClassActionType.DELETE_REPLACEMENT,
      requestedByUserId: scope.userId,
      replacementClassId: id,
    });
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof Error ? error.message : "Unable to request removal.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/teacher/timetable");
  revalidateLocalizedPath("/teacher/requests");
  return {
    status: "success" as const,
    message: "Removal request submitted to admin for approval.",
    msgID: Date.now(),
  };
}

export async function updateReplacementClassAsTeacher(input: {
  id?: string;
  timetableId: string;
  originalDate: string;
  replacementDate: string;
  startTime: string;
  endTime: string;
  room?: string;
  remark?: string;
}) {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.userId) {
    return {
      status: "error" as const,
      message: "Unauthorized.",
      msgID: Date.now(),
    };
  }

  const parsed = replacementClassCreateSchema.safeParse(input);
  if (!parsed.success || !input.id?.trim()) {
    return {
      status: "error" as const,
      message: parsed.success
        ? "Replacement class id is required."
        : parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  try {
    await createClassActionRequest(prisma, {
      schoolId: scope.schoolId,
      timetableId: parsed.data.timetableId.trim(),
      type: ClassActionType.UPDATE_REPLACEMENT,
      requestedByUserId: scope.userId,
      replacementClassId: input.id.trim(),
      originalDate: new Date(parsed.data.originalDate),
      replacementDate: new Date(parsed.data.replacementDate),
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
      room: parsed.data.room || undefined,
      reason: parsed.data.remark || undefined,
    });
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof Error ? error.message : "Unable to request update.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/teacher/replacement-classes");
  revalidateLocalizedPath("/teacher/timetable");
  revalidateLocalizedPath("/teacher/requests");
  return {
    status: "success" as const,
    message: "Update request submitted to admin for approval.",
    msgID: Date.now(),
  };
}

export async function getTeacherReplacementClasses(filters?: {
  replacementDateFrom?: Date;
}) {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId) return [];
  return prisma.replacementClass.findMany({
    where: {
      schoolId: scope.schoolId,
      staffId: scope.staffId,
      ...(filters?.replacementDateFrom
        ? { replacementDate: { gte: filters.replacementDateFrom } }
        : {}),
    },
    orderBy: [{ replacementDate: "asc" }, { startTime: "asc" }],
    select: {
      id: true,
      timetableId: true,
      originalDate: true,
      replacementDate: true,
      startTime: true,
      endTime: true,
      room: true,
      remark: true,
      section: {
        select: {
          id: true,
          name: true,
          class: { select: { name: true } },
          enrollments: { select: { student: { select: { name: true } } } },
          staffMappings: {
            include: {
              staff: { select: { name: true, gender: true } },
            },
          },
        },
      },
    },
  });
}

export async function exportTeacherTimetableToExcel(
  timeZone?: string,
): Promise<ExportState> {
  const scope = await getTeacherScope();
  const locale = await getLocale();
  if (!scope.schoolId || !scope.staffId) {
    return { status: "error", message: "Teacher profile is not linked yet." };
  }

  const slots = await prisma.timetable.findMany({
    where: {
      schoolId: scope.schoolId,
      staffId: scope.staffId,
      ...activeTimetableWhereForDate(getAppStartOfDayUtc()),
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
  });

  const exportTimeZone = resolveEffectiveTimeZone(timeZone ?? scope.timeZone);
  const gridRows = buildTimetableGridRows(slots, {
    sourceTimeZone: APP_TIME_ZONE,
    targetTimeZone: exportTimeZone,
  });
  const buffer = await buildExcelBuffer({
    sheetName: "Timetable",
    headers: timetableHeaders(),
    rows: timetableExcelRows(gridRows, locale),
  });

  const fileName = `${exportStamp(`teacher-timetable-${scope.staffId}`)}.xlsx`;
  const base64 = Buffer.from(buffer).toString("base64");
  return {
    status: "success",
    fileName,
    mimeType:
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    base64,
  };
}

export async function exportTeacherTimetableToPdf(
  timeZone?: string,
): Promise<ExportState> {
  const scope = await getTeacherScope();
  const locale = await getLocale();
  if (!scope.schoolId || !scope.staffId) {
    return { status: "error", message: "Teacher profile is not linked yet." };
  }

  const slots = await prisma.timetable.findMany({
    where: {
      schoolId: scope.schoolId,
      staffId: scope.staffId,
      ...activeTimetableWhereForDate(getAppStartOfDayUtc()),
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
  });

  const exportTimeZone = resolveEffectiveTimeZone(timeZone ?? scope.timeZone);
  const gridRows = buildTimetableGridRows(slots, {
    sourceTimeZone: APP_TIME_ZONE,
    targetTimeZone: exportTimeZone,
  });
  const buffer = await buildSimpleTablePdfBuffer({
    locale,
    title: `Timetable - ${scope.staffName ?? "Teacher"}`,
    subtitle: `Generated ${new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date())}`,
    headers: timetableHeaders(),
    rows: timetablePdfRows(gridRows, locale),
  });

  const fileName = `${exportStamp(`teacher-timetable-${scope.staffId}`)}.pdf`;
  const base64 = Buffer.from(buffer).toString("base64");
  return {
    status: "success",
    fileName,
    mimeType: "application/pdf",
    base64,
  };
}

export async function getTeacherAttendance(month?: number, year?: number) {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId) return null;

  const now = new Date();
  const targetMonth = month ?? now.getMonth() + 1;
  const targetYear = year ?? now.getFullYear();

  const startDate = new Date(Date.UTC(targetYear, targetMonth - 1, 1));
  const endDate = new Date(
    Date.UTC(targetYear, targetMonth, 0, 23, 59, 59, 999),
  );

  const [
    attendanceList,
    attendanceStats,
    assignedSections,
    timetableSections,
    attendanceSections,
    replacementSections,
    classSessionSections,
    timetables,
    replacementClasses,
  ] = await Promise.all([
    prisma.staffAttendance.findMany({
      where: {
        schoolId: scope.schoolId,
        staffId: scope.staffId,
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
      include: {
        section: {
          include: {
            class: true,
          },
        },
      },
      orderBy: { date: "desc" },
    }),
    prisma.staffAttendance.groupBy({
      by: ["status"],
      where: {
        schoolId: scope.schoolId,
        staffId: scope.staffId,
        date: {
          gte: startDate,
          lte: endDate,
        },
      },
      _count: true,
    }),
    prisma.section.findMany({
      where: {
        schoolId: scope.schoolId,
        staffMappings: { some: { staffId: scope.staffId } },
      },
      include: { class: true },
    }),
    prisma.section.findMany({
      where: {
        schoolId: scope.schoolId,
        timetables: {
          some: {
            staffId: scope.staffId,
            ...timetableOverlapsDateRangeWhere(startDate, endDate),
          },
        },
      },
      include: { class: true },
    }),
    prisma.section.findMany({
      where: {
        schoolId: scope.schoolId,
        staffAttendance: {
          some: {
            staffId: scope.staffId,
            date: { gte: startDate, lte: endDate },
          },
        },
      },
      include: { class: true },
    }),
    prisma.section.findMany({
      where: {
        schoolId: scope.schoolId,
        replacementClasses: {
          some: {
            staffId: scope.staffId,
            replacementDate: { gte: startDate, lte: endDate },
          },
        },
      },
      include: { class: true },
    }),
    prisma.section.findMany({
      where: {
        schoolId: scope.schoolId,
        classSessions: {
          some: {
            OR: [
              { scheduledStaffId: scope.staffId },
              { actualStaffId: scope.staffId },
            ],
            sessionDate: { gte: startDate, lte: endDate },
          },
        },
      },
      include: { class: true },
    }),
    prisma.timetable.findMany({
      where: {
        schoolId: scope.schoolId,
        staffId: scope.staffId,
        ...timetableOverlapsDateRangeWhere(startDate, endDate),
      },
      select: {
        sectionId: true,
        dayOfWeek: true,
        effectiveFrom: true,
        effectiveTo: true,
      },
    }),
    prisma.replacementClass.findMany({
      where: {
        schoolId: scope.schoolId,
        staffId: scope.staffId,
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
    }),
  ]);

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

  const mappedSections = Array.from(allSectionsMap.values()).sort((a, b) => {
    const classCompare = a.className.localeCompare(b.className);
    if (classCompare !== 0) return classCompare;
    return a.name.localeCompare(b.name);
  });

  const stats = attendanceStats.reduce(
    (acc, stat) => {
      acc[stat.status] = stat._count;
      return acc;
    },
    {} as Record<string, number>,
  );

  return {
    attendanceList,
    sections: mappedSections,
    timetables,
    replacementClasses,
    stats,
    month: targetMonth,
    year: targetYear,
    timeZone: scope.timeZone,
  };
}

export async function getTeacherAttendanceFormOptions() {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId) {
    return { enrollments: [], students: [], sections: [] };
  }

  const [enrollments, students, sections] = await Promise.all([
    prisma.enrollment.findMany({
      where: {
        schoolId: scope.schoolId,
        section: {
          OR: [
            { staffMappings: { some: { staffId: scope.staffId } } },
            { timetables: { some: { staffId: scope.staffId } } },
            { classSessions: { some: { OR: [{ scheduledStaffId: scope.staffId }, { actualStaffId: scope.staffId }] } } },
          ],
        },
      },
      orderBy: [
        { section: { class: { name: "asc" } } },
        { student: { name: "asc" } },
      ],
      select: {
        id: true,
        student: { select: { id: true, name: true } },
        section: {
          select: {
            id: true,
            name: true,
            class: { select: { name: true } },
          },
        },
      },
    }),
    prisma.student.findMany({
      where: {
        schoolId: scope.schoolId,
        enrollments: {
          some: {
            status: { in: ["ACTIVE", "TRANSFERRED"] },
            section: {
              OR: [
                { staffMappings: { some: { staffId: scope.staffId } } },
                { timetables: { some: { staffId: scope.staffId } } },
                { classSessions: { some: { OR: [{ scheduledStaffId: scope.staffId }, { actualStaffId: scope.staffId }] } } },
              ],
            },
          },
        },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.section.findMany({
      where: {
        schoolId: scope.schoolId,
        enrollments: {
          some: {
            status: { in: ["ACTIVE", "TRANSFERRED"] },
          },
        },
        OR: [
          { staffMappings: { some: { staffId: scope.staffId } } },
          { timetables: { some: { staffId: scope.staffId } } },
          { classSessions: { some: { OR: [{ scheduledStaffId: scope.staffId }, { actualStaffId: scope.staffId }] } } },
        ],
      },
      orderBy: [{ class: { name: "asc" } }, { name: "asc" }],
      select: {
        id: true,
        name: true,
        class: { select: { name: true } },
      },
    }),
  ]);

  return {
    enrollments: enrollments.map((row) => ({
      id: row.id,
      label: row.section.name,
    })),
    students,
    sections: sections.map((section) => ({
      id: section.id,
      name: section.name,
      class: section.class,
    })),
  };
}

export async function markTeacherAttendance(
  _prevState: TeacherActionState,
  formData: FormData,
): Promise<TeacherActionState> {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId) {
    return {
      status: "error",
      message: "Your staff profile is not linked yet.",
      msgID: Date.now(),
    };
  }

  const raw = formDataToObject(formData);
  const parsed = teacherAttendanceSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const enrollment = await prisma.enrollment.findFirst({
    where: {
      studentId: parsed.data.studentId,
      sectionId: parsed.data.sectionId,
      // Allow marking attendance for TRANSFERRED enrollments so teachers can
      // still record attendance for sessions that occurred before the effective
      // transfer date.
      status: { in: ["ACTIVE", "TRANSFERRED"] },
      schoolId: scope.schoolId,
    },
    select: { id: true, status: true },
  });

  if (!enrollment) {
    return {
      status: "error",
      message: "Student enrollment not found in this section.",
      msgID: Date.now(),
    };
  }

  // If the enrollment has been transferred, attendance can only be marked
  // for dates strictly before the effective transfer date.
  if (enrollment.status === "TRANSFERRED") {
    const transfer = await prisma.sectionTransfer.findFirst({
      where: {
        tenantId: scope.schoolId,
        studentId: parsed.data.studentId,
        fromSectionId: parsed.data.sectionId,
        status: "COMPLETED",
      },
      select: { effectiveDate: true },
    });
    if (transfer) {
      const effectiveStart = new Date(transfer.effectiveDate);
      effectiveStart.setHours(0, 0, 0, 0);
      if (parsed.data.date >= effectiveStart) {
        return {
          status: "error",
          message:
            "Attendance in the old section can only be marked for dates before the transfer effective date.",
          msgID: Date.now(),
        };
      }
    }
  }

  const isAssigned = await prisma.sectionStaff.findFirst({
    where: { sectionId: parsed.data.sectionId, staffId: scope.staffId },
    select: { id: true },
  });

  const hasSession = await prisma.classSession.findFirst({
    where: {
      sectionId: parsed.data.sectionId,
      sessionDate: parsed.data.date,
      OR: [
        { scheduledStaffId: scope.staffId },
        { actualStaffId: scope.staffId },
      ],
    },
    select: { id: true },
  });

  const hasTimetable = await prisma.timetable.findFirst({
    where: {
      schoolId: scope.schoolId,
      sectionId: parsed.data.sectionId,
      staffId: scope.staffId,
      ...activeTimetableWhereForDate(parsed.data.date),
    },
    select: { id: true },
  });

  if (!isAssigned && !hasSession && !hasTimetable) {
    return {
      status: "error",
      message: "You can only mark attendance for assigned sections or classes you teach.",
      msgID: Date.now(),
    };
  }

  const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
    schoolId: scope.schoolId,
    sectionId: parsed.data.sectionId,
    staffId: scope.staffId,
    date: parsed.data.date,
  });

  if (!classState.canMarkAttendance) {
    return {
      status: "error",
      message:
        "Attendance cannot be marked for this date because the class is cancelled and no replacement class is scheduled.",
      msgID: Date.now(),
    };
  }

  if (
    classState.requiresLeaveStatus &&
    parsed.data.status !== AttendanceStatus.LEAVE
  ) {
    return {
      status: "error",
      message: "Cancelled classes can only be marked as leave.",
      msgID: Date.now(),
    };
  }

  const existingAttendance = await prisma.attendance.findFirst({
    where: {
      enrollmentId: enrollment.id,
      date: parsed.data.date,
    },
  });

  if (existingAttendance) {
    return {
      status: "error",
      message:
        "Attendance has already been marked for this student on this date.",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.attendance.upsert({
      where: {
        enrollmentId_date: {
          enrollmentId: enrollment.id,
          date: parsed.data.date,
        },
      },
      create: {
        schoolId: scope.schoolId,
        enrollmentId: enrollment.id,
        date: parsed.data.date,
        status: parsed.data.status,
        remark: parsed.data.remark,
        createdById: scope.userId,
      },
      update: {
        status: parsed.data.status,
        remark: parsed.data.remark,
      },
    });
  } catch {
    return {
      status: "error",
      message: "Unable to save attendance.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/teacher/attendance");
  revalidateLocalizedPath("/teacher/students");
  revalidateLocalizedPath("/teacher/dashboard");
  return { status: "success", message: "Attendance saved.", msgID: Date.now() };
}

export async function getTeacherPaginatedAttendanceRecords({
  page,
  filters,
}: {
  page: number;
  filters?: TeacherAttendanceFilters;
}) {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId) {
    return {
      items: [],
      page,
      pageSize: 10,
      totalCount: 0,
      totalPages: 1,
    };
  }

  Object.entries(filters || {}).forEach(([key, value]) => {
    if (value === "ALL") {
      delete filters?.[key as keyof typeof filters];
    }
  });

  const where: Record<string, unknown> = {
    schoolId: scope.schoolId,
    ...(filters?.status ? { status: filters.status } : {}),
    ...(filters?.date ? { date: filters.date } : {}),
    ...(filters?.dateFrom || filters?.dateTo
      ? {
          date: {
            ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
            ...(filters.dateTo ? { lte: filters.dateTo } : {}),
          },
        }
      : {}),
    enrollment: {
      ...(filters?.sectionId ? { sectionId: filters.sectionId } : {}),
      ...(filters?.studentId ? { studentId: filters.studentId } : {}),
    },
    OR: [
      {
        enrollment: {
          section: {
            staffMappings: {
              some: { staffId: scope.staffId },
            },
          },
        },
      },
      {
        createdById: scope.userId,
      },
      {
        classSession: {
          OR: [
            { scheduledStaffId: scope.staffId },
            { actualStaffId: scope.staffId },
          ],
        },
      },
    ],
  };

  if (filters?.q) {
    where.OR = [
      { enrollment: { student: { name: containsInsensitive(filters.q) } } },
      { enrollment: { section: { name: containsInsensitive(filters.q) } } },
      {
        enrollment: {
          section: { class: { name: containsInsensitive(filters.q) } },
        },
      },
    ];
  }

  return paginateQuery({
    page,
    count: () => prisma.attendance.count({ where }),
    query: ({ skip, take }) =>
      prisma.attendance.findMany({
        where,
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        skip,
        take,
        select: {
          id: true,
          date: true,
          status: true,
          enrollmentId: true,
          enrollment: {
            select: {
              student: { select: { id: true, name: true } },
              section: {
                select: {
                  id: true,
                  name: true,
                  class: { select: { name: true } },
                },
              },
            },
          },
          remark: true,
        },
      }),
  });
}

export async function getTeacherAttendanceEditData(attendanceId: string) {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId) return null;

  const attendance = await prisma.attendance.findFirst({
    where: {
      id: attendanceId,
      schoolId: scope.schoolId,
      OR: [
        {
          enrollment: {
            section: {
              staffMappings: {
                some: { staffId: scope.staffId },
              },
            },
          },
        },
        {
          createdById: scope.userId,
        },
        {
          classSession: {
            OR: [
              { scheduledStaffId: scope.staffId },
              { actualStaffId: scope.staffId },
            ],
          },
        },
      ],
    },
    select: {
      id: true,
      date: true,
      status: true,
      remark: true,
      enrollment: {
        select: {
          student: { select: { id: true, name: true } },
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
  });

  if (!attendance) return null;

  const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
    schoolId: scope.schoolId,
    sectionId: attendance.enrollment.section.id,
    staffId: scope.staffId,
    date: attendance.date,
  });

  return {
    ...attendance,
    requiresLeaveStatus: classState.requiresLeaveStatus,
  };
}

export async function updateTeacherAttendance(
  _prevState: TeacherActionState,
  formData: FormData,
): Promise<TeacherActionState> {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId) {
    return {
      status: "error",
      message: "Your staff profile is not linked yet.",
      msgID: Date.now(),
    };
  }

  const raw = formDataToObject(formData);
  const parsed = attendanceUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const existing = await prisma.attendance.findFirst({
    where: {
      id: parsed.data.id,
      schoolId: scope.schoolId,
      enrollment: {
        section: {
          staffMappings: {
            some: { staffId: scope.staffId },
          },
        },
      },
    },
    select: {
      id: true,
      date: true,
      enrollment: {
        select: {
          sectionId: true,
        },
      },
    },
  });
  if (!existing) {
    return {
      status: "error",
      message: "Attendance record not found.",
      msgID: Date.now(),
    };
  }

  const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
    schoolId: scope.schoolId,
    sectionId: existing.enrollment.sectionId,
    staffId: scope.staffId,
    date: existing.date,
  });

  if (
    classState.requiresLeaveStatus &&
    parsed.data.status !== AttendanceStatus.LEAVE
  ) {
    return {
      status: "error",
      message: "Cancelled classes can only be marked as leave.",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.attendance.update({
      where: { id: parsed.data.id },
      data: {
        status: parsed.data.status,
        remark: parsed.data.remark ?? null,
      },
    });
  } catch {
    return {
      status: "error",
      message: "Unable to update attendance.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/teacher/attendance");
  revalidateLocalizedPath("/teacher/students");
  revalidateLocalizedPath("/teacher/dashboard");
  return {
    status: "success",
    message: "Attendance updated.",
    msgID: Date.now(),
  };
}

export async function getTeacherPaginatedStudents({
  page,
  filters,
}: {
  page: number;
  filters?: TeacherStudentFilters;
}) {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId) {
    return {
      items: [],
      page,
      pageSize: 10,
      totalCount: 0,
      totalPages: 1,
    };
  }

  const where: Record<string, unknown> = {
    schoolId: scope.schoolId,
    ...(filters?.status ? { status: filters.status } : {}),
    ...(filters?.sectionId ? { sectionId: filters.sectionId } : {}),
    section: {
      staffMappings: {
        some: { staffId: scope.staffId },
      },
    },
  };

  if (filters?.q) {
    where.OR = [
      { student: { name: containsInsensitive(filters.q) } },
      { section: { name: containsInsensitive(filters.q) } },
      { section: { class: { name: containsInsensitive(filters.q) } } },
    ];
  }

  return paginateQuery({
    page,
    count: () => prisma.enrollment.count({ where }),
    query: ({ skip, take }) =>
      prisma.enrollment.findMany({
        where,
        orderBy: [{ student: { name: "asc" } }, { createdAt: "desc" }],
        skip,
        take,
        select: {
          id: true,
          status: true,
          student: {
            select: {
              id: true,
              name: true,
              gender: true,
              phone: true,
            },
          },
          section: {
            select: {
              id: true,
              name: true,
              class: { select: { name: true } },
            },
          },
          progress: {
            select: {
              progress: true,
              remark: true,
              updatedAt: true,
            },
          },
        },
      }),
  });
}

export async function updateTeacherProgress(
  _prevState: TeacherActionState,
  formData: FormData,
): Promise<TeacherActionState> {
  const scope = await getTeacherScope();
  if (!scope.schoolId || !scope.staffId) {
    return {
      status: "error",
      message: "Your staff profile is not linked yet.",
      msgID: Date.now(),
    };
  }

  const raw = formDataToObject(formData);
  const parsed = enrollmentProgressSchema.safeParse({
    ...raw,
    remark: emptyToNull(raw.remark as string | undefined),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const enrollment = await prisma.enrollment.findFirst({
    where: {
      id: parsed.data.enrollmentId,
      schoolId: scope.schoolId,
      section: {
        staffMappings: {
          some: { staffId: scope.staffId },
        },
      },
    },
    select: { id: true },
  });

  if (!enrollment) {
    return {
      status: "error",
      message: "You can only update progress for assigned sections.",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.progress.upsert({
      where: { enrollmentId: parsed.data.enrollmentId },
      create: {
        schoolId: scope.schoolId,
        enrollmentId: parsed.data.enrollmentId,
        progress: parsed.data.progress,
        remark: parsed.data.remark,
      },
      update: {
        progress: parsed.data.progress,
        remark: parsed.data.remark,
      },
    });
  } catch {
    return {
      status: "error",
      message: "Unable to save progress.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/teacher/students");
  revalidateLocalizedPath("/teacher/dashboard");
  return { status: "success", message: "Progress updated.", msgID: Date.now() };
}

export async function getSectionsByStudentId(studentId: string) {
  const scope = await requireTeacherAccess();

  const sections = await prisma.section.findMany({
    where: {
      schoolId: scope.schoolId,
      enrollments: {
        some: {
          studentId,
          status: "ACTIVE",
        },
      },
      OR: [
        { staffMappings: { some: { staffId: scope.staffId ?? "" } } },
        { timetables: { some: { staffId: scope.staffId ?? "" } } },
        { classSessions: { some: { OR: [{ scheduledStaffId: scope.staffId ?? "" }, { actualStaffId: scope.staffId ?? "" }] } } },
      ],
    },
    select: {
      id: true,
      name: true,
    },
    orderBy: {
      name: "asc",
    },
  });

  // Get unique sections
  return sections.filter(
    (section, index, self) =>
      self.findIndex((s) => s.id === section.id) === index,
  );
}

export async function getTeacherSectionsByStudentAndDate(
  studentId: string,
  dateInput: string,
) {
  const scope = await requireTeacherAccess();
  if (!scope.schoolId || !scope.staffId || !studentId || !dateInput) return [];
  const staffId = scope.staffId;
  const targetDate = toUtcMidnight(new Date(`${dateInput}T00:00:00.000Z`));
  if (Number.isNaN(targetDate.getTime())) return [];

  const sections = await prisma.section.findMany({
    where: {
      schoolId: scope.schoolId,
      enrollments: {
        some: {
          studentId,
          status: "ACTIVE",
        },
      },
      OR: [
        { staffMappings: { some: { staffId } } },
        { timetables: { some: { staffId } } },
        { classSessions: { some: { OR: [{ scheduledStaffId: staffId }, { actualStaffId: staffId }] } } },
      ],
    },
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  const eligible = await Promise.all(
    sections.map(async (section) => {
      const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
        schoolId: scope.schoolId,
        sectionId: section.id,
        staffId,
        date: targetDate,
      });
      return classState.canMarkAttendance
        ? { ...section, requiresLeaveStatus: classState.requiresLeaveStatus }
        : null;
    }),
  );

  return eligible.filter(
    (
      section,
    ): section is { id: string; name: string; requiresLeaveStatus: boolean } =>
      Boolean(section),
  );
}

export async function getEnrolledStudents() {
  const scope = await requireTeacherAccess();

  const studnets = await prisma.student.findMany({
    where: {
      schoolId: scope.schoolId,
      status: "ACTIVE",
      enrollments: {
        some: {
          status: "ACTIVE",
        },
      },
    },
    select: {
      id: true,
      name: true,
    },
  });

  return studnets;
}

export async function getEnrolledSections() {
  const scope = await requireTeacherAccess();

  const sections = await prisma.section.findMany({
    where: {
      schoolId: scope.schoolId,
      enrollments: {
        some: {
          status: "ACTIVE",
        },
      },
    },
    orderBy: {
      name: "asc",
    },
    select: {
      id: true,
      name: true,
      class: {
        select: {
          name: true,
        },
      },
    },
  });

  return sections.filter(
    (section, index, self) =>
      self.findIndex((s) => s.id === section.id) === index,
  );
}
