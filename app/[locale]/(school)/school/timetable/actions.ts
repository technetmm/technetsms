"use server";

import { revalidateLocalizedPath } from "@/lib/revalidate";
import { DayOfWeek, Gender } from "@/app/generated/prisma/enums";
import { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { formDataToObject } from "@/lib/form-utils";
import { paginateQuery } from "@/lib/pagination";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import {
  replacementClassCreateSchema,
  timetableSlotSchema,
} from "@/lib/validators";
import { rangesOverlap } from "@/lib/time";
import { containsInsensitive } from "@/lib/table-filters";
import { buildExcelBuffer } from "@/lib/export/excel";
import { buildSimpleTablePdfBuffer } from "@/lib/export/pdf";
import {
  buildTimetableGridRows,
  timetableExcelRows,
  timetableHeaders,
  timetablePdfRows,
} from "@/lib/export/timetable";
import { getLocale } from "next-intl/server";
import {
  cancelTimetableClassOccurrence,
  undoTimetableClassCancellation,
} from "@/lib/class-cancel";
import {
  sendTimetableSlotNotifications,
  fetchSlotNotificationData,
} from "@/lib/timetable/timetable-slot-notifications";
import {
  createReplacementClass,
  deleteReplacementClass,
  updateReplacementClass,
} from "@/lib/replacement-class";
import { UserRole } from "@/app/generated/prisma/enums";
import { APP_TIME_ZONE, getAppStartOfDayUtc } from "@/lib/app-time";
import { resolveEffectiveTimeZone } from "@/lib/time-zone";
import {
  activeTimetableWhereForDate,
  getPreviousUtcDay,
} from "@/lib/timetable-effective";

export type TimetableActionState = {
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

export type TimetableTableFilters = {
  q?: string;
  dayOfWeek?: DayOfWeek;
  staffId?: string;
};

export async function getTimetable(
  filters?: Pick<TimetableTableFilters, "staffId">,
) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const today = getAppStartOfDayUtc();

  return prisma.timetable.findMany({
    where: {
      schoolId,
      ...activeTimetableWhereForDate(today),
      ...(filters?.staffId ? { staffId: filters.staffId } : {}),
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
      remark: true,
      staff: { select: { id: true, name: true, gender: true } },
      section: {
        select: {
          id: true,
          name: true,
          meetingLink: true,
          class: { select: { id: true, name: true } },
          enrollments: {
            where: { status: "ACTIVE" },
            select: {
              student: { select: { id: true, name: true, gender: true } },
            },
          },
        },
      },
      cancellations: {
        where: {
          cancelDate: {
            gte: today,
          },
        },
        select: {
          id: true,
          cancelDate: true,
        },
      },
      createdAt: true,
    },
  });
}

export async function getTimetableById(id: string) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  return prisma.timetable.findFirst({
    where: {
      id,
      schoolId,
    },
    select: {
      id: true,
      staffId: true,
      sectionId: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      room: true,
      remark: true,
    },
  });
}

export async function getPaginatedTimetable({
  page,
  filters,
}: {
  page: number;
  filters?: TimetableTableFilters;
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const today = getAppStartOfDayUtc();
  const where: Record<string, unknown> = {
    schoolId,
    ...activeTimetableWhereForDate(today),
  };

  if (filters?.dayOfWeek) {
    where.dayOfWeek = filters.dayOfWeek;
  }
  if (filters?.staffId) {
    where.staffId = filters.staffId;
  }

  if (filters?.q) {
    where.OR = [
      { staff: { name: containsInsensitive(filters.q) } },
      { section: { name: containsInsensitive(filters.q) } },
      { section: { class: { name: containsInsensitive(filters.q) } } },
      { room: containsInsensitive(filters.q) },
      { remark: containsInsensitive(filters.q) },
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
          remark: true,
          staff: { select: { id: true, name: true } },
          section: {
            select: {
              id: true,
              name: true,
              meetingLink: true,
              class: { select: { id: true, name: true } },
            },
          },
          createdAt: true,
        },
      }),
  });
}

async function assertNoStaffConflict(input: {
  schoolId: string;
  staffId: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  ignoreId?: string;
  effectiveFrom?: Date;
}) {
  const effectiveFrom = input.effectiveFrom ?? getAppStartOfDayUtc();
  const conflicts = await prisma.timetable.findMany({
    where: {
      schoolId: input.schoolId,
      staffId: input.staffId,
      dayOfWeek: input.dayOfWeek,
      OR: [{ effectiveTo: null }, { effectiveTo: { gte: effectiveFrom } }],
      ...(input.ignoreId ? { id: { not: input.ignoreId } } : {}),
    },
    select: {
      id: true,
      startTime: true,
      endTime: true,
      section: { select: { id: true, name: true } },
    },
  });

  const conflict = conflicts.find((slot) =>
    rangesOverlap(slot.startTime, slot.endTime, input.startTime, input.endTime),
  );

  if (conflict) {
    throw new Error(
      `Staff is already scheduled for ${conflict.section.name} (${conflict.startTime}-${conflict.endTime}).`,
    );
  }
}

export async function createTimetableSlot(
  _prev: TimetableActionState,
  formData: FormData,
): Promise<TimetableActionState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const raw = formDataToObject(formData);
  const parsed = timetableSlotSchema.safeParse(raw);
  if (!parsed.success) {
    return {
      status: "error",
      message: parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const [section, staff, mapping] = await Promise.all([
    prisma.section.findFirst({
      where: { id: parsed.data.sectionId, schoolId },
      select: { id: true },
    }),
    prisma.staff.findFirst({
      where: { id: parsed.data.staffId, schoolId },
      select: { id: true },
    }),
    prisma.sectionStaff.findFirst({
      where: { sectionId: parsed.data.sectionId, staffId: parsed.data.staffId },
      select: { id: true },
    }),
  ]);

  if (!section)
    return {
      status: "error",
      message: "Selected section is invalid.",
      msgID: Date.now(),
    };
  if (!staff)
    return {
      status: "error",
      message: "Selected staff is invalid.",
      msgID: Date.now(),
    };
  if (!mapping) {
    return {
      status: "error",
      message: "Staff must be assigned to the section before scheduling.",
      msgID: Date.now(),
    };
  }

  try {
    await assertNoStaffConflict({
      schoolId,
      staffId: parsed.data.staffId,
      dayOfWeek: parsed.data.dayOfWeek,
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
    });

    const created = await prisma.timetable.create({
      data: {
        schoolId,
        sectionId: parsed.data.sectionId,
        staffId: parsed.data.staffId,
        dayOfWeek: parsed.data.dayOfWeek,
        startTime: parsed.data.startTime,
        endTime: parsed.data.endTime,
        room: parsed.data.room || null,
        remark: parsed.data.remark || null,
        effectiveFrom: getAppStartOfDayUtc(),
      },
    });

    // Fire-and-forget: send notifications without blocking the response.
    fetchSlotNotificationData(prisma, created.id, schoolId)
      .then((data) => {
        if (data) {
          void sendTimetableSlotNotifications(prisma, {
            action: "created",
            schoolId,
            ...data,
          });
        }
      })
      .catch((err) => console.error("Slot create notification failed", err));
  } catch (error) {
    console.error("createTimetableSlot failed", error);
    return {
      status: "error",
      message: "Unable to create timetable slot.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/timetable");
  revalidateLocalizedPath("/school/sections");
  return {
    status: "success",
    message: "Timetable slot created.",
    msgID: Date.now(),
  };
}

export async function updateTimetableSlot(
  _prev: TimetableActionState,
  formData: FormData,
): Promise<TimetableActionState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const raw = formDataToObject(formData);
  const parsed = timetableSlotSchema.safeParse(raw);
  if (!parsed.success || !parsed.data.id) {
    return {
      status: "error",
      message: parsed.success
        ? "Slot id is required."
        : parsed.error.errors[0]?.message,
      msgID: Date.now(),
    };
  }

  const today = getAppStartOfDayUtc();
  const yesterday = getPreviousUtcDay(today);

  const existing = await prisma.timetable.findFirst({
    where: { id: parsed.data.id, schoolId },
    select: {
      id: true,
      effectiveFrom: true,
      sectionId: true,
      staffId: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      room: true,
      remark: true,
    },
  });
  if (!existing)
    return {
      status: "error",
      message: "Timetable slot not found.",
      msgID: Date.now(),
    };

  try {
    await assertNoStaffConflict({
      schoolId,
      staffId: parsed.data.staffId,
      dayOfWeek: parsed.data.dayOfWeek,
      startTime: parsed.data.startTime,
      endTime: parsed.data.endTime,
      ignoreId: parsed.data.id,
      effectiveFrom: today,
    });

    const shouldUpdateCurrentVersion =
      existing.effectiveFrom !== null && existing.effectiveFrom >= today;
    const updated = shouldUpdateCurrentVersion
      ? await prisma.timetable.update({
          where: { id: parsed.data.id },
          data: {
            sectionId: parsed.data.sectionId,
            staffId: parsed.data.staffId,
            dayOfWeek: parsed.data.dayOfWeek,
            startTime: parsed.data.startTime,
            endTime: parsed.data.endTime,
            room: parsed.data.room || null,
            remark: parsed.data.remark || null,
          },
          select: { id: true },
        })
      : await prisma.$transaction(async (tx) => {
          await tx.timetable.update({
            where: { id: parsed.data.id },
            data: { effectiveTo: yesterday },
          });

          const newSlot = await tx.timetable.create({
            data: {
              schoolId,
              sectionId: parsed.data.sectionId,
              staffId: parsed.data.staffId,
              dayOfWeek: parsed.data.dayOfWeek,
              startTime: parsed.data.startTime,
              endTime: parsed.data.endTime,
              room: parsed.data.room || null,
              remark: parsed.data.remark || null,
              effectiveFrom: today,
            },
            select: { id: true },
          });

          // Migrate future cancellations
          await tx.timetableCancellation.updateMany({
            where: {
              timetableId: parsed.data.id,
              cancelDate: { gte: today },
            },
            data: {
              timetableId: newSlot.id,
            },
          });

          // Migrate future/pending replacement classes
          await tx.replacementClass.updateMany({
            where: {
              timetableId: parsed.data.id,
              OR: [
                { replacementDate: { gte: today } },
                { originalDate: { gte: today } },
              ],
            },
            data: {
              timetableId: newSlot.id,
            },
          });

          // Migrate pending or future class action requests
          await tx.classActionRequest.updateMany({
            where: {
              timetableId: parsed.data.id,
              OR: [
                { status: "PENDING" },
                { cancelDate: { gte: today } },
                { replacementDate: { gte: today } },
                { originalDate: { gte: today } },
              ],
            },
            data: {
              timetableId: newSlot.id,
            },
          });

          return newSlot;
        });

    // Fire-and-forget: send notifications without blocking the response.
    fetchSlotNotificationData(prisma, updated.id, schoolId)
      .then((data) => {
        if (data) {
          void sendTimetableSlotNotifications(prisma, {
            action: "updated",
            schoolId,
            ...data,
          });
        }
      })
      .catch((err) => console.error("Slot update notification failed", err));
  } catch (error) {
    console.error("updateTimetableSlot failed", error);
    return {
      status: "error",
      message: "Unable to update timetable slot.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/timetable");
  revalidateLocalizedPath("/school/sections");
  revalidateLocalizedPath("/school/reporting/attendance");
  return {
    status: "success",
    message: "Timetable slot updated.",
    msgID: Date.now(),
  };
}

export async function deleteTimetableSlot(
  _prev: TimetableActionState,
  formData: FormData,
): Promise<TimetableActionState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const id = String(formData.get("id") ?? "");
  if (!id) throw new Error("Slot id is required.");

  const slot = await prisma.timetable.findFirst({
    where: { id, schoolId },
    select: { id: true },
  });

  if (!slot) throw new Error("Timetable slot not found.");

  // Fetch notification data BEFORE deleting the slot.
  const notifData = await fetchSlotNotificationData(prisma, id, schoolId);

  await prisma.timetable.update({
    where: { id },
    data: { effectiveTo: getPreviousUtcDay(getAppStartOfDayUtc()) },
  });

  // Fire-and-forget: send notifications.
  if (notifData) {
    void sendTimetableSlotNotifications(prisma, {
      action: "deleted",
      schoolId,
      ...notifData,
    }).catch((err) => console.error("Slot delete notification failed", err));
  }

  revalidateLocalizedPath("/school/timetable");
  revalidateLocalizedPath("/school/reporting/attendance");
  return {
    status: "success",
    message: "Timetable slot deleted",
    msgID: Date.now(),
  };
}

export async function deleteTimetableSlotById(id: string) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  if (!id) {
    return {
      status: "error" as const,
      message: "Slot id is required.",
      msgID: Date.now(),
    };
  }

  const slot = await prisma.timetable.findFirst({
    where: { id, schoolId },
    select: { id: true },
  });

  if (!slot) {
    return {
      status: "error" as const,
      message: "Timetable slot not found.",
      msgID: Date.now(),
    };
  }

  // Fetch notification data BEFORE deleting the slot.
  const notifData = await fetchSlotNotificationData(prisma, slot.id, schoolId);

  try {
    await prisma.timetable.update({
      where: { id: slot.id },
      data: { effectiveTo: getPreviousUtcDay(getAppStartOfDayUtc()) },
    });
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof Error ? error.message : "Unable to delete slot.",
      msgID: Date.now(),
    };
  }

  // Fire-and-forget: send notifications.
  if (notifData) {
    void sendTimetableSlotNotifications(prisma, {
      action: "deleted",
      schoolId,
      ...notifData,
    }).catch((err) => console.error("Slot delete notification failed", err));
  }

  revalidateLocalizedPath("/school/timetable");
  revalidateLocalizedPath("/school/sections");
  revalidateLocalizedPath("/school/reporting/attendance");
  return { status: "success" as const, msgID: Date.now() };
}

export async function moveTimetableSlot(id: string, dayOfWeek: DayOfWeek) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  if (!id) {
    return {
      status: "error" as const,
      message: "Slot id is required.",
      msgID: Date.now(),
    };
  }

  const slot = await prisma.timetable.findFirst({
    where: { id, schoolId },
    select: {
      id: true,
      sectionId: true,
      staffId: true,
      effectiveFrom: true,
      startTime: true,
      endTime: true,
      room: true,
      remark: true,
    },
  });

  if (!slot) {
    return {
      status: "error" as const,
      message: "Timetable slot not found.",
      msgID: Date.now(),
    };
  }

  try {
    await assertNoStaffConflict({
      schoolId,
      staffId: slot.staffId,
      dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
      ignoreId: slot.id,
      effectiveFrom: getAppStartOfDayUtc(),
    });

    const today = getAppStartOfDayUtc();
    if (slot.effectiveFrom !== null && slot.effectiveFrom >= today) {
      await prisma.timetable.update({
        where: { id: slot.id },
        data: { dayOfWeek },
      });
    } else {
      await prisma.$transaction(async (tx) => {
        await tx.timetable.update({
          where: { id: slot.id },
          data: { effectiveTo: getPreviousUtcDay(today) },
        });

        await tx.timetable.create({
          data: {
            schoolId,
            sectionId: slot.sectionId,
            staffId: slot.staffId,
            dayOfWeek,
            startTime: slot.startTime,
            endTime: slot.endTime,
            room: slot.room,
            remark: slot.remark,
            effectiveFrom: today,
          },
        });
      });
    }
  } catch (error) {
    return {
      status: "error" as const,
      message: error instanceof Error ? error.message : "Unable to move slot.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/timetable");
  revalidateLocalizedPath("/school/reporting/attendance");
  return { status: "success" as const, msgID: Date.now() };
}

export async function duplicateTimetableSlot(id: string, dayOfWeek: DayOfWeek) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  if (!id) {
    return {
      status: "error" as const,
      message: "Slot id is required.",
      msgID: Date.now(),
    };
  }

  const slot = await prisma.timetable.findFirst({
    where: { id, schoolId },
    select: {
      id: true,
      sectionId: true,
      staffId: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      room: true,
      remark: true,
    },
  });

  if (!slot) {
    return {
      status: "error" as const,
      message: "Timetable slot not found.",
      msgID: Date.now(),
    };
  }

  if (slot.dayOfWeek === dayOfWeek) {
    return {
      status: "error" as const,
      message: "Choose a different day to paste this slot.",
      msgID: Date.now(),
    };
  }

  try {
    await assertNoStaffConflict({
      schoolId,
      staffId: slot.staffId,
      dayOfWeek,
      startTime: slot.startTime,
      endTime: slot.endTime,
      effectiveFrom: getAppStartOfDayUtc(),
    });

    const duplicated = await prisma.timetable.create({
      data: {
        schoolId,
        sectionId: slot.sectionId,
        staffId: slot.staffId,
        dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        room: slot.room,
        remark: slot.remark,
        effectiveFrom: getAppStartOfDayUtc(),
      },
    });

    // Fire-and-forget: send notifications for the duplicated slot.
    fetchSlotNotificationData(prisma, duplicated.id, schoolId)
      .then((data) => {
        if (data) {
          void sendTimetableSlotNotifications(prisma, {
            action: "created",
            schoolId,
            ...data,
          });
        }
      })
      .catch((err) => console.error("Slot duplicate notification failed", err));
  } catch (error) {
    return {
      status: "error" as const,
      message: error instanceof Error ? error.message : "Unable to paste slot.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/timetable");
  revalidateLocalizedPath("/school/sections");
  return { status: "success" as const, msgID: Date.now() };
}

export async function cancelTimetableClassForDate(input: {
  timetableId: string;
  cancelDate: string;
  reason?: string;
}) {
  const user = await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  if (!input.timetableId?.trim()) {
    return {
      status: "error" as const,
      message: "Slot id is required.",
      msgID: Date.now(),
    };
  }

  try {
    await cancelTimetableClassOccurrence(prisma, {
      schoolId,
      timetableId: input.timetableId.trim(),
      cancelDate: input.cancelDate,
      reason: input.reason,
      cancelledByUserId: user.id,
      role: user.role,
    });
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof Error ? error.message : "Unable to cancel class.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/timetable");
  revalidateLocalizedPath("/school/cancelled-classes");
  revalidateLocalizedPath("/school/dashboard");
  revalidateLocalizedPath("/school/notifications");
  revalidateLocalizedPath("/teacher/notifications");

  return {
    status: "success" as const,
    message: "Class cancelled for selected date.",
    msgID: Date.now(),
  };
}

export async function undoCancelTimetableClassForDate(input: {
  timetableId: string;
  cancelDate: string;
}) {
  const user = await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  if (!input.timetableId?.trim()) {
    return {
      status: "error" as const,
      message: "Slot id is required.",
      msgID: Date.now(),
    };
  }

  try {
    await undoTimetableClassCancellation(prisma, {
      schoolId,
      timetableId: input.timetableId.trim(),
      cancelDate: input.cancelDate,
      cancelledByUserId: user.id,
      role: user.role,
    });
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof Error
          ? error.message
          : "Unable to undo class cancellation.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/timetable");
  revalidateLocalizedPath("/school/cancelled-classes");
  revalidateLocalizedPath("/school/dashboard");
  revalidateLocalizedPath("/school/notifications");
  revalidateLocalizedPath("/teacher/notifications");

  return {
    status: "success" as const,
    message: "Class cancellation removed for selected date.",
    msgID: Date.now(),
  };
}

export async function getAssignedStaffs() {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const staff = await prisma.staff.findMany({
    where: {
      schoolId,
      sections: {
        some: { staffId: { not: "" } },
      },
    },
    select: {
      id: true,
      name: true,
    },
    orderBy: { name: "asc" },
  });

  return staff;
}

export async function getSectionsByStaffId(staffId: string) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const sections = await prisma.section.findMany({
    where: {
      schoolId,
      staffMappings: {
        some: {
          staffId,
        },
      },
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
    orderBy: { name: "asc" },
  });

  return sections;
}

export async function createReplacementClassAsAdmin(input: {
  timetableId: string;
  originalDate: string;
  replacementDate: string;
  startTime: string;
  endTime: string;
  room?: string;
  remark?: string;
}) {
  const user = await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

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
    await createReplacementClass(prisma, {
      schoolId,
      createdByUserId: user.id,
      role: user.role,
      ...parsed.data,
    });
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof Error
          ? error.message
          : "Unable to create replacement class.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/timetable");
  revalidateLocalizedPath("/school/replacement-classes");
  revalidateLocalizedPath("/teacher/timetable");
  revalidateLocalizedPath("/teacher/notifications");
  revalidateLocalizedPath("/school/notifications");
  return {
    status: "success" as const,
    message: "Replacement class scheduled.",
    msgID: Date.now(),
  };
}

export async function deleteReplacementClassAsAdmin(id: string) {
  const user = await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  try {
    await deleteReplacementClass(prisma, {
      schoolId,
      replacementClassId: id,
      actorUserId: user.id,
      role: user.role ?? UserRole.SCHOOL_ADMIN,
    });
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof Error
          ? error.message
          : "Unable to delete replacement class.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/timetable");
  revalidateLocalizedPath("/school/replacement-classes");
  return {
    status: "success" as const,
    message: "Replacement class removed.",
    msgID: Date.now(),
  };
}

export async function updateReplacementClassAsAdmin(input: {
  id?: string;
  timetableId: string;
  originalDate: string;
  replacementDate: string;
  startTime: string;
  endTime: string;
  room?: string;
  remark?: string;
}) {
  const user = await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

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
    await updateReplacementClass(prisma, {
      schoolId,
      replacementClassId: input.id.trim(),
      actorUserId: user.id,
      role: user.role,
      ...parsed.data,
    });
  } catch (error) {
    return {
      status: "error" as const,
      message:
        error instanceof Error
          ? error.message
          : "Unable to update replacement class.",
      msgID: Date.now(),
    };
  }

  revalidateLocalizedPath("/school/replacement-classes");
  revalidateLocalizedPath("/school/timetable");
  return {
    status: "success" as const,
    message: "Replacement class updated.",
    msgID: Date.now(),
  };
}

export async function getReplacementClasses(filters?: {
  q?: string;
  staffId?: string;
  replacementDateFrom?: Date;
  replacementDateTo?: Date;
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const where: Prisma.ReplacementClassWhereInput = { schoolId };

  if (filters?.staffId) {
    where.staffId = filters.staffId;
  }

  if (filters?.replacementDateFrom || filters?.replacementDateTo) {
    where.replacementDate = {
      ...(filters.replacementDateFrom
        ? { gte: filters.replacementDateFrom }
        : {}),
      ...(filters.replacementDateTo ? { lte: filters.replacementDateTo } : {}),
    };
  }

  if (filters?.q) {
    where.OR = [
      { staff: { name: containsInsensitive(filters.q) } },
      { section: { name: containsInsensitive(filters.q) } },
      { section: { class: { name: containsInsensitive(filters.q) } } },
      { room: containsInsensitive(filters.q) },
      { remark: containsInsensitive(filters.q) },
    ];
  }

  return prisma.replacementClass.findMany({
    where,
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
          meetingLink: true,
          class: { select: { id: true, name: true } },
          enrollments: {
            select: {
              student: { select: { name: true, id: true, gender: true } },
            },
          },
          staffMappings: {
            include: {
              staff: { select: { name: true, gender: true } },
            },
          },
        },
      },
      staff: { select: { id: true, name: true, gender: true } },
    },
  });
}

export async function getPaginatedReplacementClasses({
  page,
  filters,
}: {
  page: number;
  filters?: {
    q?: string;
    staffId?: string;
    replacementDateFrom?: Date;
    replacementDateTo?: Date;
  };
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const where: Prisma.ReplacementClassWhereInput = { schoolId };

  if (filters?.staffId) {
    where.staffId = filters.staffId;
  }

  if (filters?.replacementDateFrom || filters?.replacementDateTo) {
    where.replacementDate = {
      ...(filters.replacementDateFrom
        ? { gte: filters.replacementDateFrom }
        : {}),
      ...(filters.replacementDateTo ? { lte: filters.replacementDateTo } : {}),
    };
  }

  if (filters?.q) {
    where.OR = [
      { staff: { name: containsInsensitive(filters.q) } },
      { section: { name: containsInsensitive(filters.q) } },
      { section: { class: { name: containsInsensitive(filters.q) } } },
      { room: containsInsensitive(filters.q) },
      { remark: containsInsensitive(filters.q) },
    ];
  }

  return paginateQuery({
    page,
    count: () => prisma.replacementClass.count({ where }),
    query: ({ skip, take }) =>
      prisma.replacementClass.findMany({
        where,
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
              meetingLink: true,
              class: { select: { id: true, name: true } },
              enrollments: { select: { student: { select: { name: true } } } },
              staffMappings: {
                include: {
                  staff: { select: { name: true, gender: true } },
                },
              },
            },
          },
          staff: { select: { id: true, name: true, gender: true } },
        },
        skip,
        take,
      }),
  });
}

export async function getCancelledClasses(filters?: {
  q?: string;
  staffId?: string;
  cancelDateFrom?: Date;
  cancelDateTo?: Date;
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const where: Prisma.TimetableCancellationWhereInput = { schoolId };

  if (filters?.staffId) {
    where.timetable = { staffId: filters.staffId };
  }

  if (filters?.cancelDateFrom || filters?.cancelDateTo) {
    where.cancelDate = {
      ...(filters.cancelDateFrom ? { gte: filters.cancelDateFrom } : {}),
      ...(filters.cancelDateTo ? { lte: filters.cancelDateTo } : {}),
    };
  }

  if (filters?.q) {
    where.OR = [
      { timetable: { staff: { name: containsInsensitive(filters.q) } } },
      { timetable: { section: { name: containsInsensitive(filters.q) } } },
      {
        timetable: {
          section: { class: { name: containsInsensitive(filters.q) } },
        },
      },
      { timetable: { room: containsInsensitive(filters.q) } },
      { reason: containsInsensitive(filters.q) },
      { cancelledBy: { name: containsInsensitive(filters.q) } },
    ];
  }

  return prisma.timetableCancellation.findMany({
    where,
    orderBy: [{ cancelDate: "asc" }, { createdAt: "desc" }],
    select: {
      id: true,
      timetableId: true,
      cancelDate: true,
      reason: true,
      cancelledBy: { select: { name: true } },
      timetable: {
        select: {
          startTime: true,
          endTime: true,
          room: true,
          staff: { select: { name: true } },
          section: {
            select: {
              name: true,
              class: { select: { name: true } },
            },
          },
        },
      },
    },
  });
}

export async function getPaginatedCancelledClasses({
  page,
  filters,
}: {
  page: number;
  filters?: {
    q?: string;
    staffId?: string;
    cancelDateFrom?: Date;
    cancelDateTo?: Date;
  };
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const where: Prisma.TimetableCancellationWhereInput = { schoolId };

  if (filters?.staffId) {
    where.timetable = { staffId: filters.staffId };
  }

  if (filters?.cancelDateFrom || filters?.cancelDateTo) {
    where.cancelDate = {
      ...(filters.cancelDateFrom ? { gte: filters.cancelDateFrom } : {}),
      ...(filters.cancelDateTo ? { lte: filters.cancelDateTo } : {}),
    };
  }

  if (filters?.q) {
    where.OR = [
      { timetable: { staff: { name: containsInsensitive(filters.q) } } },
      { timetable: { section: { name: containsInsensitive(filters.q) } } },
      {
        timetable: {
          section: { class: { name: containsInsensitive(filters.q) } },
        },
      },
      { timetable: { room: containsInsensitive(filters.q) } },
      { reason: containsInsensitive(filters.q) },
      { cancelledBy: { name: containsInsensitive(filters.q) } },
    ];
  }

  return paginateQuery({
    page,
    count: () => prisma.timetableCancellation.count({ where }),
    query: ({ skip, take }) =>
      prisma.timetableCancellation.findMany({
        where,
        orderBy: [{ cancelDate: "asc" }, { createdAt: "desc" }],
        select: {
          id: true,
          timetableId: true,
          cancelDate: true,
          reason: true,
          cancelledBy: { select: { name: true } },
          timetable: {
            select: {
              startTime: true,
              endTime: true,
              room: true,
              staff: { select: { name: true } },
              section: {
                select: {
                  name: true,
                  class: { select: { name: true } },
                },
              },
            },
          },
        },
        skip,
        take,
      }),
  });
}

export async function exportStaffTimetableToExcel(
  staffId: string,
  timeZone?: string,
): Promise<ExportState> {
  await requireSchoolAdminAccess();
  const locale = await getLocale();
  const schoolId = await requireTenant();
  if (!staffId) return { status: "error", message: "Staff id is required." };

  const [staff, slots] = await Promise.all([
    prisma.staff.findFirst({
      where: { id: staffId, schoolId },
      select: { name: true },
    }),
    prisma.timetable.findMany({
      where: { schoolId, staffId },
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

  if (!staff) return { status: "error", message: "Staff not found." };

  const exportTimeZone = resolveEffectiveTimeZone(timeZone);
  const gridRows = buildTimetableGridRows(slots, {
    sourceTimeZone: APP_TIME_ZONE,
    targetTimeZone: exportTimeZone,
  });
  const buffer = await buildExcelBuffer({
    sheetName: "Timetable",
    headers: timetableHeaders(),
    rows: timetableExcelRows(gridRows, locale),
  });

  const fileName = `${exportStamp(`timetable-${staffId}`)}.xlsx`;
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
  timeZone?: string,
): Promise<ExportState> {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const locale = await getLocale();
  if (!staffId) return { status: "error", message: "Staff id is required." };

  const [staff, slots] = await Promise.all([
    prisma.staff.findFirst({
      where: { id: staffId, schoolId },
      select: { name: true, gender: true },
    }),
    prisma.timetable.findMany({
      where: { schoolId, staffId },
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

  if (!staff) return { status: "error", message: "Staff not found." };

  const exportTimeZone = resolveEffectiveTimeZone(timeZone);
  const gridRows = buildTimetableGridRows(slots, {
    sourceTimeZone: APP_TIME_ZONE,
    targetTimeZone: exportTimeZone,
  });
  const buffer = await buildSimpleTablePdfBuffer({
    locale,
    title: `Timetable - ${staff.gender === Gender.MALE ? "Sir." : "Tr."} ${staff.name}`,
    subtitle: `Generated ${new Intl.DateTimeFormat("en-US", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date())}`,
    headers: timetableHeaders(),
    rows: timetablePdfRows(gridRows, locale),
  });

  const fileName = `${exportStamp(`timetable-${staffId}`)}.pdf`;
  const base64 = Buffer.from(buffer).toString("base64");
  return {
    status: "success",
    fileName,
    mimeType: "application/pdf",
    base64,
  };
}
