"use server";

import { getServerAuth } from "@/auth";
import { AttendanceStatus } from "@/app/generated/prisma/enums";
import { revalidateLocalizedPath } from "@/lib/revalidate";
import { prisma } from "@/lib/prisma";
import { formDataToObject } from "@/lib/form-utils";
import { paginateQuery } from "@/lib/pagination";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import {
  staffAttendanceSchema,
  attendanceUpdateSchema,
} from "@/lib/validators";
import { containsInsensitive } from "@/lib/table-filters";
import {
  getAttendanceClassStateForSectionOnDate,
  toUtcMidnight,
} from "@/lib/attendance-schedule";
import { activeTimetableWhereForDate } from "@/lib/timetable-effective";
import {
  correctStaffAttendance,
  markStaffAttendanceFromLegacyInput,
} from "@/lib/modules/attendance/services/attendance.service";
import { logAction } from "@/lib/audit-log";

export type StaffAttendanceActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  msgID?: number;
};

export type StaffAttendanceTableFilters = {
  q?: string;
  status?: "PRESENT" | "ABSENT" | "LATE" | "LEAVE";
  dateFrom?: Date;
  dateTo?: Date;
};

export async function getStaffAttendance() {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  return prisma.staffAttendance.findMany({
    where: { schoolId },
    orderBy: [{ date: "desc" }, { createdAt: "desc" }],
    take: 200,
    select: {
      id: true,
      date: true,
      status: true,
      staff: { select: { id: true, name: true } },
      section: {
        select: {
          id: true,
          name: true,
          class: { select: { id: true, name: true } },
        },
      },
      createdAt: true,
      createdBy: {
        select: {
          id: true,
          name: true,
        },
      },
    } as any,
  });
}

export async function getPaginatedStaffAttendance({
  page,
  filters,
}: {
  page: number;
  filters?: StaffAttendanceTableFilters;
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const where: Record<string, unknown> = { schoolId };

  if (filters?.status) {
    where.status = filters.status;
  }

  if (filters?.dateFrom || filters?.dateTo) {
    where.date = {
      ...(filters.dateFrom ? { gte: filters.dateFrom } : {}),
      ...(filters.dateTo ? { lte: filters.dateTo } : {}),
    };
  }

  if (filters?.q) {
    where.OR = [
      { staff: { name: containsInsensitive(filters.q) } },
      { section: { name: containsInsensitive(filters.q) } },
      { section: { class: { name: containsInsensitive(filters.q) } } },
    ];
  }

  return paginateQuery({
    page,
    count: () => prisma.staffAttendance.count({ where }),
    query: ({ skip, take }) =>
      prisma.staffAttendance.findMany({
        where,
        orderBy: [{ date: "desc" }, { createdAt: "desc" }],
        skip,
        take,
        select: {
          id: true,
          date: true,
          status: true,
          staff: { select: { id: true, name: true } },
          section: {
            select: {
              id: true,
              name: true,
              class: { select: { id: true, name: true } },
            },
          },
          remark: true,
          createdAt: true,
          createdBy: {
            select: {
              id: true,
              name: true,
            },
          },
        } as any,
      }),
  });
}

export async function markStaffAttendance(
  _prev: StaffAttendanceActionState,
  formData: FormData,
): Promise<StaffAttendanceActionState> {
  const session = await getServerAuth();
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const raw = formDataToObject(formData);
  const parsed = staffAttendanceSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const [staff, section, mapping] = await Promise.all([
    prisma.staff.findFirst({
      where: { id: parsed.data.staffId, schoolId },
      select: { id: true },
    }),
    prisma.section.findFirst({
      where: { id: parsed.data.sectionId, schoolId },
      select: { id: true },
    }),
    prisma.sectionStaff.findFirst({
      where: {
        staffId: parsed.data.staffId,
        sectionId: parsed.data.sectionId,
      },
      select: { id: true },
    }),
  ]);

  if (!staff)
    return {
      status: "error",
      message: "Selected staff is invalid.",
      msgID: Date.now(),
    };
  if (!section)
    return {
      status: "error",
      message: "Selected section is invalid.",
      msgID: Date.now(),
    };

  const hasSession = await prisma.classSession.findFirst({
    where: {
      sectionId: parsed.data.sectionId,
      sessionDate: parsed.data.date,
      OR: [
        { scheduledStaffId: parsed.data.staffId },
        { actualStaffId: parsed.data.staffId },
      ],
    },
    select: { id: true },
  });

  const hasTimetable = await prisma.timetable.findFirst({
    where: {
      schoolId,
      sectionId: parsed.data.sectionId,
      staffId: parsed.data.staffId,
      ...activeTimetableWhereForDate(parsed.data.date),
    },
    select: { id: true },
  });

  if (!mapping && !hasSession && !hasTimetable) {
    return {
      status: "error",
      message:
        "Staff must be assigned to the section or have scheduled classes on that date before marking attendance.",
      msgID: Date.now(),
    };
  }

  const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
    schoolId,
    sectionId: parsed.data.sectionId,
    staffId: parsed.data.staffId,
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

  const existingAttendance = await prisma.staffAttendance.findFirst({
    where: {
      staffId: parsed.data.staffId,
      sectionId: parsed.data.sectionId,
      date: parsed.data.date,
    },
    select: { id: true },
  });

  if (existingAttendance) {
    return {
      status: "error",
      message: "Attendance already marked for this staff and section.",
      msgID: Date.now(),
    };
  }

  try {
    await markStaffAttendanceFromLegacyInput(prisma, {
      schoolId,
      staffId: parsed.data.staffId,
      sectionId: parsed.data.sectionId,
      date: parsed.data.date,
      status: parsed.data.status,
      remark: parsed.data.remark,
      actorId: session?.user?.id,
    });
  } catch {
    return {
      status: "error",
      message: "Unable to save staff attendance.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/staff-attendance");
  return {
    status: "success",
    message: "Staff attendance saved.",
    msgID: Date.now(),
  };
}

export async function getSectionsByStaffAndDay(
  staffId: string,
  dayOfWeek: string,
) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  // Get timetables for this staff on the specified day of week
  const timetables = await prisma.timetable.findMany({
    where: {
      schoolId,
      staffId,
      dayOfWeek: dayOfWeek as any, // Cast to any to handle enum type
      ...activeTimetableWhereForDate(new Date()),
    },
    select: {
      sectionId: true,
    },
  });

  if (timetables.length === 0) {
    return [];
  }

  // Get unique section IDs
  const sectionIds = [...new Set(timetables.map((t) => t.sectionId))];

  // Get sections details
  const sections = await prisma.section.findMany({
    where: {
      id: { in: sectionIds },
      schoolId,
    },
    select: {
      id: true,
      name: true,
    },
  });

  return sections;
}

export async function getSectionsByStaffAndDate(
  staffId: string,
  dateInput: string,
) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  if (!staffId || !dateInput) return [];

  const targetDate = toUtcMidnight(new Date(`${dateInput}T00:00:00.000Z`));
  if (Number.isNaN(targetDate.getTime())) return [];

  const sections = await prisma.section.findMany({
    where: {
      schoolId,
      OR: [
        { staffMappings: { some: { staffId } } },
        { timetables: { some: { staffId } } },
        { classSessions: { some: { OR: [{ scheduledStaffId: staffId }, { actualStaffId: staffId }] } } },
      ],
    },
    select: {
      id: true,
      name: true,
    },
    orderBy: { name: "asc" },
  });

  const eligible = await Promise.all(
    sections.map(async (section) => {
      const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
        schoolId,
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

export async function deleteStaffAttendance(
  _prev: StaffAttendanceActionState,
  formData: FormData,
): Promise<StaffAttendanceActionState> {
  const actor = await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const attendanceId = formData.get("id") as string;
  if (!attendanceId) {
    return {
      status: "error",
      message: "Attendance ID is required.",
      msgID: Date.now(),
    };
  }

  // Verify the attendance record belongs to the school
  const existingAttendance = await prisma.staffAttendance.findFirst({
    where: {
      id: attendanceId,
      schoolId,
    },
    select: {
      id: true,
      date: true,
      status: true,
      staffId: true,
      sectionId: true,
      classSessionId: true,
    },
  });

  if (!existingAttendance) {
    return {
      status: "error",
      message: "Attendance record not found.",
      msgID: Date.now(),
    };
  }

  try {
    await prisma.staffAttendance.delete({
      where: { id: existingAttendance.id },
    });
    await logAction({
      action: "DELETE",
      entity: "StaffAttendance",
      entityId: existingAttendance.id,
      schoolId,
      userId: actor.id,
      metadata: {
        staffId: existingAttendance.staffId,
        sectionId: existingAttendance.sectionId,
        classSessionId: existingAttendance.classSessionId,
        date: existingAttendance.date.toISOString(),
        status: existingAttendance.status,
      },
    });
  } catch {
    return {
      status: "error",
      message: "Unable to delete staff attendance.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/staff-attendance");
  revalidateLocalizedPath("/school/analytics");
  revalidateLocalizedPath("/school/reporting/attendance/staffs");
  return {
    status: "success",
    message: "Staff attendance deleted.",
    msgID: Date.now(),
  };
}

export async function getAssignedStaffs() {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const staff = await prisma.staff.findMany({
    where: {
      schoolId,
      OR: [
        { sections: { some: {} } },
        { timetables: { some: { schoolId } } },
        { attendanceLogs: { some: { schoolId } } },
        { scheduledClassSessions: { some: { schoolId } } },
        { actualClassSessions: { some: { schoolId } } },
      ],
    },
    select: {
      id: true,
      name: true,
    },
    orderBy: { name: 'asc' }
  });

  return staff;
}

export async function getStaffAttendanceEditData(id: string) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const attendance = await prisma.staffAttendance.findFirst({
    where: { id, schoolId },
    select: {
      id: true,
      date: true,
      status: true,
      remark: true,
      staff: { select: { id: true, name: true } },
      section: {
        select: {
          id: true,
          name: true,
          class: { select: { name: true } },
        },
      },
      createdBy: {
        select: {
          id: true,
          name: true,
        },
      },
    },
  });

  if (!attendance) return null;

  const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
    schoolId,
    sectionId: attendance.section.id,
    staffId: attendance.staff.id,
    date: attendance.date,
  });

  return {
    ...attendance,
    requiresLeaveStatus: classState.requiresLeaveStatus,
  };
}

export async function updateStaffAttendance(
  _prev: StaffAttendanceActionState,
  formData: FormData,
): Promise<StaffAttendanceActionState> {
  const session = await getServerAuth();
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const raw = formDataToObject(formData);
  const parsed = attendanceUpdateSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const existing = await prisma.staffAttendance.findFirst({
    where: { id: parsed.data.id, schoolId },
    select: { id: true, staffId: true, sectionId: true, date: true },
  });
  if (!existing) {
    return {
      status: "error",
      message: "Attendance record not found.",
      msgID: Date.now(),
    };
  }

  const classState = await getAttendanceClassStateForSectionOnDate(prisma, {
    schoolId,
    sectionId: existing.sectionId,
    staffId: existing.staffId,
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
    await correctStaffAttendance(prisma, {
      schoolId,
      attendanceId: parsed.data.id,
      status: parsed.data.status,
      remark: parsed.data.remark,
      reason: parsed.data.remark,
      actorId: session?.user?.id,
    });
  } catch {
    return {
      status: "error",
      message: "Unable to update staff attendance.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/staff-attendance");
  return {
    status: "success",
    message: "Staff attendance updated.",
    msgID: Date.now(),
  };
}
