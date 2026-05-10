import { UserRole } from "@/app/generated/prisma/enums";
import type { PrismaClient } from "@/app/generated/prisma/client";
import { createNotification } from "@/lib/notifications/notifications";
import { deliverPushPayloadToSubscriptions } from "@/lib/push/delivery";
import { formatTimetableTimeWithTimeZone } from "./formatter";
import { getLocale } from "next-intl/server";
import { getServerAuth } from "@/auth";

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
  const locale = await getLocale();
  const session = await getServerAuth();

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

  // Auto-mark teacher and student attendance as LEAVE for the cancelled occurrence.
  await db.staffAttendance.upsert({
    where: {
      staffId_sectionId_date: {
        staffId: slot.staff.id,
        sectionId: slot.section.id,
        date: cancelDate,
      },
    },
    create: {
      schoolId: slot.schoolId,
      staffId: slot.staff.id,
      sectionId: slot.section.id,
      date: cancelDate,
      status: "LEAVE",
      remark: "Auto-marked leave from class cancellation.",
      createdById: input.cancelledByUserId,
    },
    update: {
      status: "LEAVE",
      remark: "Auto-marked leave from class cancellation.",
      createdById: input.cancelledByUserId,
    },
  });

  const activeEnrollments = await db.enrollment.findMany({
    where: {
      schoolId: slot.schoolId,
      sectionId: slot.section.id,
      status: "ACTIVE",
    },
    select: { id: true },
  });

  if (activeEnrollments.length > 0) {
    await db.$transaction(
      activeEnrollments.map((enrollment) =>
        db.attendance.upsert({
          where: {
            enrollmentId_date: {
              enrollmentId: enrollment.id,
              date: cancelDate,
            },
          },
          create: {
            schoolId: slot.schoolId,
            enrollmentId: enrollment.id,
            date: cancelDate,
            status: "LEAVE",
            remark: "Auto-marked leave from class cancellation.",
            createdById: input.cancelledByUserId,
          },
          update: {
            status: "LEAVE",
            remark: "Auto-marked leave from class cancellation.",
            createdById: input.cancelledByUserId,
          },
        }),
      ),
    );
  }

  const dateLabel = prettyDate(cancelDate);
  const sectionLabel = `${slot.section.name} (${slot.section.class.name})`;
  const timeLabel = `${formatTimetableTimeWithTimeZone(slot.startTime, locale, session?.user.timeZone)}-${formatTimetableTimeWithTimeZone(slot.endTime, locale, session?.user.timeZone)}`;
  const reasonLabel = input.reason?.trim()
    ? ` Reason: ${input.reason.trim()}`
    : "";

  const recipients = new Map<string, { role: string; userRole: UserRole }>();

  if (slot.staff.userId) {
    recipients.set(slot.staff.userId, {
      role: "teacher",
      userRole: UserRole.TEACHER,
    });
  }

  for (const enrollment of slot.section.enrollments) {
    if (!enrollment.student.userId) {
      continue;
    }
    recipients.set(enrollment.student.userId, {
      role: "student",
      userRole: UserRole.STUDENT,
    });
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
    recipients.set(user.id, {
      role: "school",
      userRole: UserRole.SCHOOL_ADMIN,
    });
  }

  for (const [userId, meta] of recipients) {
    await createNotification(db, {
      userId,
      type: "timetable.class_cancelled",
      title: "Class cancelled",
      message: `${sectionLabel} on ${dateLabel} at ${timeLabel} is cancelled.${reasonLabel}`,
      sourceKey: `class-cancel:${slot.id}:${dateLabel}:${userId}:${Date.now()}`,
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

  // Send push notifications to all recipients (except the acting user).
  try {
    const recipientsByUrl = new Map<string, string[]>();
    for (const [userId, meta] of recipients.entries()) {
      if (userId === input.cancelledByUserId) continue;
      const url =
        meta.userRole === UserRole.TEACHER
          ? "/teacher/timetable"
          : meta.userRole === UserRole.STUDENT
            ? "/student/timetable"
            : "/school/timetable";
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
            title: "Class cancelled",
            body: `${sectionLabel} on ${dateLabel} at ${timeLabel} is cancelled.${reasonLabel}`,
            url,
            tag: `class-cancel:${slot.id}:${dateLabel}`,
            type: "timetable-class-cancelled",
            metadata: {
              timetableId: slot.id,
              cancelDate: dateLabel,
            },
          },
        });
      }
    }
  } catch (error) {
    console.error("Failed to send class cancel push notifications", error);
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
  const locale = await getLocale();
  const session = await getServerAuth();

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

  // Delete auto-created staff attendance record for the cancelled occurrence
  await db.staffAttendance.deleteMany({
    where: {
      staffId: slot.staff.id,
      sectionId: slot.section.id,
      date: cancelDate,
      remark: "Auto-marked leave from class cancellation.",
    },
  });

  // Delete auto-created student attendance records for the cancelled occurrence
  await db.attendance.deleteMany({
    where: {
      enrollment: {
        schoolId: slot.schoolId,
        sectionId: slot.section.id,
        status: "ACTIVE",
      },
      date: cancelDate,
      remark: "Auto-marked leave from class cancellation.",
    },
  });

  const dateLabel = prettyDate(cancelDate);
  const sectionLabel = `${slot.section.name} (${slot.section.class.name})`;
  const timeLabel = `${formatTimetableTimeWithTimeZone(slot.startTime, locale, session?.user.timeZone)}-${formatTimetableTimeWithTimeZone(slot.endTime, locale, session?.user.timeZone)}`;

  const recipients = new Map<string, { role: string; userRole: UserRole }>();

  if (slot.staff.userId) {
    recipients.set(slot.staff.userId, {
      role: "teacher",
      userRole: UserRole.TEACHER,
    });
  }

  for (const enrollment of slot.section.enrollments) {
    if (!enrollment.student.userId) {
      continue;
    }
    recipients.set(enrollment.student.userId, {
      role: "student",
      userRole: UserRole.STUDENT,
    });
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
    recipients.set(user.id, {
      role: "school",
      userRole: UserRole.SCHOOL_ADMIN,
    });
  }

  for (const [userId, meta] of recipients) {
    await createNotification(db, {
      userId,
      type: "timetable.class_uncancelled",
      title: "Class uncancelled",
      message: `${sectionLabel} on ${dateLabel} at ${timeLabel} is no longer cancelled.`,
      sourceKey: `class-uncancel:${slot.id}:${dateLabel}:${userId}:${Date.now()}`,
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

  // Send push notifications to all recipients (except the acting user).
  try {
    const recipientsByUrl = new Map<string, string[]>();
    for (const [userId, meta] of recipients.entries()) {
      if (userId === input.cancelledByUserId) continue;
      const url =
        meta.userRole === UserRole.TEACHER
          ? "/teacher/timetable"
          : meta.userRole === UserRole.STUDENT
            ? "/student/timetable"
            : "/school/timetable";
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
            title: "Class uncancelled",
            body: `${sectionLabel} on ${dateLabel} at ${timeLabel} is no longer cancelled.`,
            url,
            tag: `class-uncancel:${slot.id}:${dateLabel}`,
            type: "timetable-class-uncancelled",
            metadata: {
              timetableId: slot.id,
              cancelDate: dateLabel,
            },
          },
        });
      }
    }
  } catch (error) {
    console.error("Failed to send class uncancel push notifications", error);
  }

  return {
    uncancelled: true,
    cancelDate: dateLabel,
  };
}

export async function cleanupExpiredCancellations(db: PrismaClient) {
  const todayUtc = new Date();
  const oneWeekAgoUtc = new Date(
    Date.UTC(
      todayUtc.getUTCFullYear(),
      todayUtc.getUTCMonth(),
      todayUtc.getUTCDate() - 7,
      0,
      0,
      0,
      0,
    ),
  );

  // Only remove cancellation records, keep attendance records intact
  const result = await db.timetableCancellation.deleteMany({
    where: {
      cancelDate: {
        lt: oneWeekAgoUtc,
      },
    },
  });

  return {
    deletedCount: result.count,
    thresholdUtc: oneWeekAgoUtc.toISOString(),
  };
}
