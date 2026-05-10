import {
  AttendanceStatus,
  DayOfWeek,
  UserRole,
} from "@/app/generated/prisma/enums";
import type { PrismaClient } from "@/app/generated/prisma/client";
import { createNotification } from "@/lib/notifications/notifications";
import { deliverPushPayloadToSubscriptions } from "@/lib/push/delivery";
import { rangesOverlap } from "@/lib/time";

function parseUtcDateInput(dateInput: string, label: string) {
  const value = dateInput.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error(`${label} must be in YYYY-MM-DD format.`);
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new Error(`Invalid ${label.toLowerCase()}.`);
  }

  return date;
}

function utcDateKey(date: Date) {
  return date.toISOString().slice(0, 10);
}

function dateToDayOfWeek(date: Date): DayOfWeek {
  const day = date.getUTCDay();
  const map: DayOfWeek[] = [
    DayOfWeek.SUN,
    DayOfWeek.MON,
    DayOfWeek.TUE,
    DayOfWeek.WED,
    DayOfWeek.THU,
    DayOfWeek.FRI,
    DayOfWeek.SAT,
  ];
  return map[day] ?? DayOfWeek.MON;
}

export async function createReplacementClass(
  db: PrismaClient,
  input: {
    schoolId: string;
    timetableId: string;
    originalDate: string;
    replacementDate: string;
    startTime: string;
    endTime: string;
    room?: string;
    remark?: string;
    createdByUserId: string;
    role: UserRole;
  },
) {
  const originalDate = parseUtcDateInput(input.originalDate, "Original date");
  const replacementDate = parseUtcDateInput(
    input.replacementDate,
    "Replacement date",
  );

  const slot = await db.timetable.findFirst({
    where: {
      id: input.timetableId,
      schoolId: input.schoolId,
      ...(input.role === UserRole.TEACHER
        ? { staff: { userId: input.createdByUserId } }
        : {}),
    },
    select: {
      id: true,
      schoolId: true,
      sectionId: true,
      staffId: true,
      dayOfWeek: true,
      section: {
        select: {
          id: true,
          name: true,
          class: { select: { name: true } },
          enrollments: {
            where: { status: "ACTIVE" },
            select: { student: { select: { userId: true } } },
          },
        },
      },
      staff: { select: { name: true, userId: true } },
    },
  });

  if (!slot) {
    throw new Error("Timetable slot not found.");
  }

  const originalDay = dateToDayOfWeek(originalDate);
  if (originalDay !== slot.dayOfWeek) {
    throw new Error("Original date does not match the timetable slot day.");
  }

  const cancellation = await db.timetableCancellation.findUnique({
    where: {
      timetableId_cancelDate: {
        timetableId: slot.id,
        cancelDate: originalDate,
      },
    },
    select: { id: true },
  });
  if (!cancellation) {
    throw new Error("Create a class cancellation for the original date first.");
  }

  const existingReplacement = await db.replacementClass.findUnique({
    where: {
      timetableId_originalDate: {
        timetableId: slot.id,
        originalDate,
      },
    },
    select: { id: true },
  });

  if (existingReplacement) {
    throw new Error(
      "A replacement class already exists for this cancelled class.",
    );
  }

  const replacementDay = dateToDayOfWeek(replacementDate);

  const [sameDaySlots, sameDayReplacements] = await Promise.all([
    db.timetable.findMany({
      where: {
        schoolId: input.schoolId,
        staffId: slot.staffId,
        dayOfWeek: replacementDay,
      },
      select: {
        id: true,
        startTime: true,
        endTime: true,
        cancellations: {
          where: { cancelDate: replacementDate },
          select: { id: true },
        },
      },
    }),
    db.replacementClass.findMany({
      where: {
        schoolId: input.schoolId,
        staffId: slot.staffId,
        replacementDate,
      },
      select: { id: true, startTime: true, endTime: true },
    }),
  ]);

  const timetableConflict = sameDaySlots.find(
    (row) =>
      row.cancellations.length === 0 &&
      rangesOverlap(row.startTime, row.endTime, input.startTime, input.endTime),
  );
  if (timetableConflict) {
    throw new Error(
      "Teacher has a timetable conflict on the replacement date.",
    );
  }

  const replacementConflict = sameDayReplacements.find((row) =>
    rangesOverlap(row.startTime, row.endTime, input.startTime, input.endTime),
  );
  if (replacementConflict) {
    throw new Error(
      "Teacher already has another replacement class at this time.",
    );
  }

  const created = await db.$transaction(async (tx) => {
    const replacement = await tx.replacementClass.create({
      data: {
        schoolId: input.schoolId,
        timetableId: slot.id,
        sectionId: slot.sectionId,
        staffId: slot.staffId,
        originalDate,
        replacementDate,
        startTime: input.startTime,
        endTime: input.endTime,
        room: input.room?.trim() || null,
        remark: input.remark?.trim() || null,
        createdByUserId: input.createdByUserId,
      },
    });

    await tx.staffAttendance.upsert({
      where: {
        staffId_sectionId_date: {
          staffId: slot.staffId,
          sectionId: slot.sectionId,
          date: originalDate,
        },
      },
      update: {
        status: AttendanceStatus.LEAVE,
        remark: "Auto-marked leave from replacement class scheduling.",
        createdById: input.createdByUserId,
      },
      create: {
        schoolId: input.schoolId,
        staffId: slot.staffId,
        sectionId: slot.sectionId,
        date: originalDate,
        status: AttendanceStatus.LEAVE,
        remark: "Auto-marked leave from replacement class scheduling.",
        createdById: input.createdByUserId,
      },
    });

    return replacement;
  });

  const recipients = new Set<string>();
  if (slot.staff.userId) recipients.add(slot.staff.userId);
  for (const row of slot.section.enrollments) {
    if (row.student.userId) recipients.add(row.student.userId);
  }
  const admins = await db.user.findMany({
    where: {
      schoolId: input.schoolId,
      role: { in: [UserRole.SCHOOL_SUPER_ADMIN, UserRole.SCHOOL_ADMIN] },
    },
    select: { id: true, role: true },
  });
  for (const admin of admins) recipients.add(admin.id);

  const replacementDateLabel = utcDateKey(replacementDate);
  const originalDateLabel = utcDateKey(originalDate);
  const body = `Replacement class scheduled for ${slot.section.name} (${slot.section.class.name}) on ${replacementDateLabel} ${input.startTime}-${input.endTime}. Original date: ${originalDateLabel}.`;

  for (const userId of recipients) {
    await createNotification(db, {
      userId,
      type: "timetable.replacement_created",
      title: "Replacement class scheduled",
      message: body,
      sourceKey: `replacement-class:${created.id}:${userId}:${Date.now()}`,
      metadata: {
        replacementClassId: created.id,
        timetableId: slot.id,
        sectionId: slot.section.id,
        sectionName: slot.section.name,
        className: slot.section.class.name,
        staffId: slot.staffId,
        staffName: slot.staff.name,
        originalDate: originalDateLabel,
        replacementDate: replacementDateLabel,
        startTime: input.startTime,
        endTime: input.endTime,
      },
    });
  }

  // Send push notifications to all recipients (except acting user).
  try {
    const recipientsByUrl = new Map<string, string[]>();
    for (const userId of recipients) {
      if (userId === input.createdByUserId) continue;
      
      // Determine user role and URL
      let url = "/school/timetable"; // default for admins
      if (slot.staff.userId === userId) {
        url = "/teacher/timetable";
      } else if (slot.section.enrollments.some(e => e.student.userId === userId)) {
        url = "/student/timetable";
      }
      
      const existing = recipientsByUrl.get(url);
      if (existing) {
        existing.push(userId);
      } else {
        recipientsByUrl.set(url, [userId]);
      }
    }

    for (const [url, userIds] of recipientsByUrl) {
      const subscriptions = await db.pushSubscription.findMany({
        where: { userId: { in: userIds } },
      });

      if (subscriptions.length > 0) {
        await deliverPushPayloadToSubscriptions(db, {
          subscriptions,
          payload: {
            title: "Replacement class scheduled",
            body,
            url,
            tag: `replacement-class:${created.id}`,
            type: "timetable-replacement-class-created",
            metadata: {
              replacementClassId: created.id,
              replacementDate: replacementDateLabel,
            },
          },
        });
      }
    }
  } catch (error) {
    console.error("Failed to send replacement class create push notifications", error);
  }

  return created;
}

export async function deleteReplacementClass(
  db: PrismaClient,
  input: {
    schoolId: string;
    replacementClassId: string;
    actorUserId: string;
    role: UserRole;
  },
) {
  const replacement = await db.replacementClass.findFirst({
    where: {
      id: input.replacementClassId,
      schoolId: input.schoolId,
      ...(input.role === UserRole.TEACHER
        ? { staff: { userId: input.actorUserId } }
        : {}),
    },
    select: {
      id: true,
      replacementDate: true,
      originalDate: true,
      startTime: true,
      endTime: true,
      section: {
        select: {
          id: true,
          name: true,
          class: { select: { name: true } },
          enrollments: {
            where: { status: "ACTIVE" },
            select: { student: { select: { userId: true } } },
          },
        },
      },
      staff: { select: { id: true, name: true, userId: true } },
    },
  });

  if (!replacement) {
    throw new Error("Replacement class not found.");
  }

  await db.replacementClass.delete({ where: { id: replacement.id } });

  // Send notifications
  const recipients = new Set<string>();
  if (replacement.staff.userId) recipients.add(replacement.staff.userId);
  for (const enrollment of replacement.section.enrollments) {
    if (enrollment.student.userId) recipients.add(enrollment.student.userId);
  }
  const admins = await db.user.findMany({
    where: {
      schoolId: input.schoolId,
      role: { in: [UserRole.SCHOOL_SUPER_ADMIN, UserRole.SCHOOL_ADMIN] },
    },
    select: { id: true },
  });
  for (const admin of admins) recipients.add(admin.id);

  const replacementDateLabel = utcDateKey(replacement.replacementDate);
  const originalDateLabel = utcDateKey(replacement.originalDate);
  const body = `Replacement class cancelled for ${replacement.section.name} (${replacement.section.class.name}) on ${replacementDateLabel} ${replacement.startTime}-${replacement.endTime}. Original date: ${originalDateLabel}.`;

  for (const userId of recipients) {
    await createNotification(db, {
      userId,
      type: "timetable.replacement_deleted",
      title: "Replacement class cancelled",
      message: body,
      sourceKey: `replacement-class-delete:${replacement.id}:${userId}:${Date.now()}`,
      metadata: {
        replacementClassId: replacement.id,
        sectionId: replacement.section.id,
        sectionName: replacement.section.name,
        className: replacement.section.class.name,
        staffId: replacement.staff.id,
        staffName: replacement.staff.name,
        originalDate: originalDateLabel,
        replacementDate: replacementDateLabel,
        startTime: replacement.startTime,
        endTime: replacement.endTime,
      },
    });
  }

  // Send push notifications to all recipients (except acting user).
  try {
    const recipientsByUrl = new Map<string, string[]>();
    for (const userId of recipients) {
      if (userId === input.actorUserId) continue;
      
      // Determine user role and URL
      let url = "/school/timetable"; // default for admins
      if (replacement.staff.userId === userId) {
        url = "/teacher/timetable";
      } else if (replacement.section.enrollments.some(e => e.student.userId === userId)) {
        url = "/student/timetable";
      }
      
      const existing = recipientsByUrl.get(url);
      if (existing) {
        existing.push(userId);
      } else {
        recipientsByUrl.set(url, [userId]);
      }
    }

    for (const [url, userIds] of recipientsByUrl) {
      const subscriptions = await db.pushSubscription.findMany({
        where: { userId: { in: userIds } },
      });

      if (subscriptions.length > 0) {
        await deliverPushPayloadToSubscriptions(db, {
          subscriptions,
          payload: {
            title: "Replacement class cancelled",
            body,
            url,
            tag: `replacement-class-delete:${replacement.id}`,
            type: "timetable-replacement-class-deleted",
            metadata: {
              replacementClassId: replacement.id,
              replacementDate: replacementDateLabel,
            },
          },
        });
      }
    }
  } catch (error) {
    console.error("Failed to send replacement class delete push notifications", error);
  }

  return { deleted: true };
}

export async function updateReplacementClass(
  db: PrismaClient,
  input: {
    schoolId: string;
    replacementClassId: string;
    timetableId: string;
    originalDate: string;
    replacementDate: string;
    startTime: string;
    endTime: string;
    room?: string;
    remark?: string;
    actorUserId: string;
    role: UserRole;
  },
) {
  const originalDate = parseUtcDateInput(input.originalDate, "Original date");
  const replacementDate = parseUtcDateInput(
    input.replacementDate,
    "Replacement date",
  );

  const existing = await db.replacementClass.findFirst({
    where: {
      id: input.replacementClassId,
      schoolId: input.schoolId,
      ...(input.role === UserRole.TEACHER
        ? { staff: { userId: input.actorUserId } }
        : {}),
    },
    select: { id: true },
  });

  if (!existing) {
    throw new Error("Replacement class not found.");
  }

  const slot = await db.timetable.findFirst({
    where: {
      id: input.timetableId,
      schoolId: input.schoolId,
      ...(input.role === UserRole.TEACHER
        ? { staff: { userId: input.actorUserId } }
        : {}),
    },
    select: {
      id: true,
      sectionId: true,
      staffId: true,
      dayOfWeek: true,
    },
  });

  if (!slot) {
    throw new Error("Timetable slot not found.");
  }

  // const originalDay = dateToDayOfWeek(originalDate);
  // if (originalDay !== slot.dayOfWeek) {
  //   throw new Error("Original date does not match the timetable slot day.");
  // }

  const duplicate = await db.replacementClass.findFirst({
    where: {
      schoolId: input.schoolId,
      timetableId: slot.id,
      originalDate,
      id: { not: existing.id },
    },
    select: { id: true },
  });
  if (duplicate) {
    throw new Error(
      "A replacement class already exists for this cancelled class.",
    );
  }

  const replacementDay = dateToDayOfWeek(replacementDate);
  const [sameDaySlots, sameDayReplacements] = await Promise.all([
    db.timetable.findMany({
      where: {
        schoolId: input.schoolId,
        staffId: slot.staffId,
        dayOfWeek: replacementDay,
      },
      select: {
        startTime: true,
        endTime: true,
        cancellations: {
          where: { cancelDate: replacementDate },
          select: { id: true },
        },
      },
    }),
    db.replacementClass.findMany({
      where: {
        schoolId: input.schoolId,
        staffId: slot.staffId,
        replacementDate,
        id: { not: existing.id },
      },
      select: { startTime: true, endTime: true },
    }),
  ]);

  const timetableConflict = sameDaySlots.find(
    (row) =>
      row.cancellations.length === 0 &&
      rangesOverlap(row.startTime, row.endTime, input.startTime, input.endTime),
  );
  if (timetableConflict) {
    throw new Error(
      "Teacher has a timetable conflict on the replacement date.",
    );
  }
  const replacementConflict = sameDayReplacements.find((row) =>
    rangesOverlap(row.startTime, row.endTime, input.startTime, input.endTime),
  );
  if (replacementConflict) {
    throw new Error(
      "Teacher already has another replacement class at this time.",
    );
  }

  const updated = await db.replacementClass.update({
    where: { id: existing.id },
    data: {
      timetableId: slot.id,
      sectionId: slot.sectionId,
      staffId: slot.staffId,
      originalDate,
      replacementDate,
      startTime: input.startTime,
      endTime: input.endTime,
      room: input.room?.trim() || null,
      remark: input.remark?.trim() || null,
      createdByUserId: input.actorUserId,
    },
  });

  // Get full details for notifications
  const replacementDetails = await db.replacementClass.findFirst({
    where: { id: existing.id },
    select: {
      id: true,
      section: {
        select: {
          id: true,
          name: true,
          class: { select: { name: true } },
          enrollments: {
            where: { status: "ACTIVE" },
            select: { student: { select: { userId: true } } },
          },
        },
      },
      staff: { select: { id: true, name: true, userId: true } },
    },
  });

  if (replacementDetails) {
    const recipients = new Set<string>();
    if (replacementDetails.staff.userId) recipients.add(replacementDetails.staff.userId);
    for (const enrollment of replacementDetails.section.enrollments) {
      if (enrollment.student.userId) recipients.add(enrollment.student.userId);
    }
    const admins = await db.user.findMany({
      where: {
        schoolId: input.schoolId,
        role: { in: [UserRole.SCHOOL_SUPER_ADMIN, UserRole.SCHOOL_ADMIN] },
      },
      select: { id: true },
    });
    for (const admin of admins) recipients.add(admin.id);

    const replacementDateLabel = utcDateKey(replacementDate);
    const originalDateLabel = utcDateKey(originalDate);
    const body = `Replacement class updated for ${replacementDetails.section.name} (${replacementDetails.section.class.name}) on ${replacementDateLabel} ${input.startTime}-${input.endTime}. Original date: ${originalDateLabel}.`;

    for (const userId of recipients) {
      await createNotification(db, {
        userId,
        type: "timetable.replacement_updated",
        title: "Replacement class updated",
        message: body,
        sourceKey: `replacement-class-update:${updated.id}:${userId}:${Date.now()}`,
        metadata: {
          replacementClassId: updated.id,
          timetableId: slot.id,
          sectionId: replacementDetails.section.id,
          sectionName: replacementDetails.section.name,
          className: replacementDetails.section.class.name,
          staffId: replacementDetails.staff.id,
          staffName: replacementDetails.staff.name,
          originalDate: originalDateLabel,
          replacementDate: replacementDateLabel,
          startTime: input.startTime,
          endTime: input.endTime,
        },
      });
    }

    // Send push notifications to all recipients (except acting user).
    try {
      const recipientsByUrl = new Map<string, string[]>();
      for (const userId of recipients) {
        if (userId === input.actorUserId) continue;
        
        // Determine user role and URL
        let url = "/school/timetable"; // default for admins
        if (replacementDetails.staff.userId === userId) {
          url = "/teacher/timetable";
        } else if (replacementDetails.section.enrollments.some(e => e.student.userId === userId)) {
          url = "/student/timetable";
        }
        
        const existing = recipientsByUrl.get(url);
        if (existing) {
          existing.push(userId);
        } else {
          recipientsByUrl.set(url, [userId]);
        }
      }

      for (const [url, userIds] of recipientsByUrl) {
        const subscriptions = await db.pushSubscription.findMany({
          where: { userId: { in: userIds } },
        });

        if (subscriptions.length > 0) {
          await deliverPushPayloadToSubscriptions(db, {
            subscriptions,
            payload: {
              title: "Replacement class updated",
              body,
              url,
              tag: `replacement-class-update:${updated.id}`,
              type: "timetable-replacement-class-updated",
              metadata: {
                replacementClassId: updated.id,
                replacementDate: replacementDateLabel,
              },
            },
          });
        }
      }
    } catch (error) {
      console.error("Failed to send replacement class update push notifications", error);
    }
  }

  return updated;
}

export async function cleanupExpiredReplacementClasses(db: PrismaClient) {
  const todayUtc = new Date();
  const midnightUtc = new Date(
    Date.UTC(
      todayUtc.getUTCFullYear(),
      todayUtc.getUTCMonth(),
      todayUtc.getUTCDate(),
      0,
      0,
      0,
      0,
    ),
  );

  // Only remove replacement class records, keep attendance records intact
  const result = await db.replacementClass.deleteMany({
    where: {
      replacementDate: {
        lt: midnightUtc,
      },
    },
  });

  return {
    deletedCount: result.count,
    thresholdUtc: midnightUtc.toISOString(),
  };
}
