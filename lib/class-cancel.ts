import { UserRole } from "@/app/generated/prisma/enums";
import type { PrismaClient } from "@/app/generated/prisma/client";
import { createNotification } from "@/lib/notifications/notifications";

function parseCancelDateInput(dateInput: string) {
  const value = dateInput.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new Error("Cancel date must be in YYYY-MM-DD format.");
  }

  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new Error("Invalid cancel date.");
  }

  return date;
}

function prettyDate(date: Date) {
  const year = date.getUTCFullYear();
  const month = String(date.getUTCMonth() + 1).padStart(2, "0");
  const day = String(date.getUTCDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export async function cancelTimetableClassOccurrence(
  db: PrismaClient,
  input: {
    schoolId: string;
    timetableId: string;
    cancelDate: string;
    reason?: string;
    cancelledByUserId: string;
    role: UserRole;
  },
) {
  const cancelDate = parseCancelDateInput(input.cancelDate);

  const slot = await db.timetable.findFirst({
    where: {
      id: input.timetableId,
      schoolId: input.schoolId,
      ...(input.role === UserRole.TEACHER
        ? { staff: { userId: input.cancelledByUserId } }
        : {}),
    },
    select: {
      id: true,
      schoolId: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      staff: {
        select: {
          id: true,
          name: true,
          userId: true,
        },
      },
      section: {
        select: {
          id: true,
          name: true,
          class: { select: { name: true } },
          enrollments: {
            where: { status: "ACTIVE" },
            select: {
              student: {
                select: {
                  id: true,
                  userId: true,
                  name: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!slot) {
    throw new Error("Timetable slot not found.");
  }

  const existing = await db.timetableCancellation.findUnique({
    where: {
      timetableId_cancelDate: {
        timetableId: slot.id,
        cancelDate,
      },
    },
    select: { id: true },
  });

  if (existing) {
    throw new Error("This class is already cancelled for the selected date.");
  }

  await db.timetableCancellation.create({
    data: {
      schoolId: slot.schoolId,
      timetableId: slot.id,
      cancelDate,
      reason: input.reason?.trim() || null,
      cancelledByUserId: input.cancelledByUserId,
    },
  });

  const dateLabel = prettyDate(cancelDate);
  const sectionLabel = `${slot.section.name} (${slot.section.class.name})`;
  const timeLabel = `${slot.startTime}-${slot.endTime}`;
  const reasonLabel = input.reason?.trim()
    ? ` Reason: ${input.reason.trim()}`
    : "";

  const recipients = new Map<string, { role: string }>();

  if (slot.staff.userId) {
    recipients.set(slot.staff.userId, { role: "teacher" });
  }

  for (const enrollment of slot.section.enrollments) {
    if (!enrollment.student.userId) {
      continue;
    }
    recipients.set(enrollment.student.userId, { role: "student" });
  }

  const schoolUsers = await db.user.findMany({
    where: {
      schoolId: input.schoolId,
      role: {
        in: [UserRole.SCHOOL_SUPER_ADMIN, UserRole.SCHOOL_ADMIN],
      },
    },
    select: { id: true },
  });

  for (const user of schoolUsers) {
    recipients.set(user.id, { role: "school" });
  }

  for (const [userId, meta] of recipients) {
    await createNotification(db, {
      userId,
      type: "timetable.class_cancelled",
      title: "Class cancelled",
      message: `${sectionLabel} on ${dateLabel} at ${timeLabel} is cancelled.${reasonLabel}`,
      sourceKey: `class-cancel:${slot.id}:${dateLabel}:${userId}`,
      metadata: {
        timetableId: slot.id,
        sectionId: slot.section.id,
        sectionName: slot.section.name,
        className: slot.section.class.name,
        staffId: slot.staff.id,
        staffName: slot.staff.name,
        cancelDate: dateLabel,
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        reason: input.reason?.trim() || null,
        audience: meta.role,
      },
    });
  }

  return {
    cancelled: true,
    cancelDate: dateLabel,
  };
}

export async function undoTimetableClassCancellation(
  db: PrismaClient,
  input: {
    schoolId: string;
    timetableId: string;
    cancelDate: string;
    cancelledByUserId: string;
    role: UserRole;
  },
) {
  const cancelDate = parseCancelDateInput(input.cancelDate);

  const slot = await db.timetable.findFirst({
    where: {
      id: input.timetableId,
      schoolId: input.schoolId,
      ...(input.role === UserRole.TEACHER
        ? { staff: { userId: input.cancelledByUserId } }
        : {}),
    },
    select: {
      id: true,
      schoolId: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      staff: {
        select: {
          id: true,
          name: true,
          userId: true,
        },
      },
      section: {
        select: {
          id: true,
          name: true,
          class: { select: { name: true } },
          enrollments: {
            where: { status: "ACTIVE" },
            select: {
              student: {
                select: {
                  id: true,
                  userId: true,
                  name: true,
                },
              },
            },
          },
        },
      },
    },
  });

  if (!slot) {
    throw new Error("Timetable slot not found.");
  }

  const existingCancellation = await db.timetableCancellation.findUnique({
    where: {
      timetableId_cancelDate: {
        timetableId: slot.id,
        cancelDate,
      },
    },
    select: { id: true },
  });

  if (!existingCancellation) {
    throw new Error("No cancellation found for the selected date.");
  }

  await db.timetableCancellation.delete({
    where: { id: existingCancellation.id },
  });

  const dateLabel = prettyDate(cancelDate);
  const sectionLabel = `${slot.section.name} (${slot.section.class.name})`;
  const timeLabel = `${slot.startTime}-${slot.endTime}`;

  const recipients = new Map<string, { role: string }>();

  if (slot.staff.userId) {
    recipients.set(slot.staff.userId, { role: "teacher" });
  }

  for (const enrollment of slot.section.enrollments) {
    if (!enrollment.student.userId) {
      continue;
    }
    recipients.set(enrollment.student.userId, { role: "student" });
  }

  const schoolUsers = await db.user.findMany({
    where: {
      schoolId: input.schoolId,
      role: {
        in: [UserRole.SCHOOL_SUPER_ADMIN, UserRole.SCHOOL_ADMIN],
      },
    },
    select: { id: true },
  });

  for (const user of schoolUsers) {
    recipients.set(user.id, { role: "school" });
  }

  for (const [userId, meta] of recipients) {
    await createNotification(db, {
      userId,
      type: "timetable.class_uncancelled",
      title: "Class uncancelled",
      message: `${sectionLabel} on ${dateLabel} at ${timeLabel} is no longer cancelled.`,
      sourceKey: `class-uncancel:${slot.id}:${dateLabel}:${userId}`,
      metadata: {
        timetableId: slot.id,
        sectionId: slot.section.id,
        sectionName: slot.section.name,
        className: slot.section.class.name,
        staffId: slot.staff.id,
        staffName: slot.staff.name,
        cancelDate: dateLabel,
        dayOfWeek: slot.dayOfWeek,
        startTime: slot.startTime,
        endTime: slot.endTime,
        audience: meta.role,
      },
    });
  }

  return {
    uncancelled: true,
    cancelDate: dateLabel,
  };
}
