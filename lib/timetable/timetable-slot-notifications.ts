import { UserRole } from "@/app/generated/prisma/enums";
import type { PrismaClient } from "@/app/generated/prisma/client";
import { createNotification } from "@/lib/notifications/notifications";
import { deliverPushPayloadToSubscriptions } from "@/lib/push/delivery";
import { formatTimetableTimeWithTimeZone } from "../formatter";
import { getLocale } from "next-intl/server";
import { getServerAuth } from "@/auth";

export type SlotNotificationAction = "created" | "updated" | "deleted";

type SlotNotificationInput = {
  action: SlotNotificationAction;
  schoolId: string;
  slotId: string;
  sectionName: string;
  className: string;
  staffId: string;
  staffName: string;
  staffUserId: string | null;
  dayOfWeek: string;
  startTime: string;
  endTime: string;
  enrolledStudentUserIds: string[];
};

const ACTION_META: Record<
  SlotNotificationAction,
  { type: string; title: string; verb: string }
> = {
  created: {
    type: "timetable.slot_created",
    title: "New timetable slot",
    verb: "added",
  },
  updated: {
    type: "timetable.slot_updated",
    title: "Timetable slot updated",
    verb: "updated",
  },
  deleted: {
    type: "timetable.slot_deleted",
    title: "Timetable slot removed",
    verb: "removed",
  },
};

function buildSourceKey(
  action: SlotNotificationAction,
  slotId: string,
  userId: string,
) {
  // Include a timestamp so repeated operations on the same slot each create
  // their own notification instead of being deduplicated by the upsert.
  return `timetable-slot:${action}:${slotId}:${userId}:${Date.now()}`;
}

function getTargetUrlByRole(role: UserRole) {
  if (role === UserRole.TEACHER) {
    return "/teacher/timetable";
  }
  if (role === UserRole.STUDENT) {
    return "/student/timetable";
  }
  if (role === UserRole.SCHOOL_SUPER_ADMIN || role === UserRole.SCHOOL_ADMIN) {
    return "/school/timetable";
  }
  return "/school/timetable";
}

/**
 * Send database notifications + push notifications for a timetable slot
 * create / update / delete event.
 *
 * Recipients: assigned teacher + enrolled students + school admins.
 *
 * This function intentionally never throws so it can be called fire-and-forget
 * without breaking the main server action flow.
 */
export async function sendTimetableSlotNotifications(
  db: PrismaClient,
  input: SlotNotificationInput,
) {
  try {
    const locale = await getLocale();
    const session = await getServerAuth();
    const meta = ACTION_META[input.action];
    const sectionLabel = `${input.sectionName} (${input.className})`;
    const timeLabel = `${formatTimetableTimeWithTimeZone(input.startTime, locale, session?.user.timeZone)}-${formatTimetableTimeWithTimeZone(input.endTime, locale, session?.user.timeZone)}`;
    const message = `${sectionLabel} on ${input.dayOfWeek} at ${timeLabel} has been ${meta.verb}.`;

    // ── Determine recipients ──────────────────────────────────────────
    const recipients = new Map<string, UserRole>();

    // Teacher
    if (input.staffUserId) {
      recipients.set(input.staffUserId, UserRole.TEACHER);
    }

    // Enrolled students
    for (const studentUserId of input.enrolledStudentUserIds) {
      recipients.set(studentUserId, UserRole.STUDENT);
    }

    // School admins
    const schoolAdmins = await db.user.findMany({
      where: {
        schoolId: input.schoolId,
        role: {
          in: [UserRole.SCHOOL_SUPER_ADMIN, UserRole.SCHOOL_ADMIN],
        },
      },
      select: { id: true, role: true },
    });

    for (const admin of schoolAdmins) {
      recipients.set(admin.id, admin.role);
    }

    // ── Save DB notifications ─────────────────────────────────────────
    for (const [userId] of recipients) {
      await createNotification(db, {
        userId,
        type: meta.type,
        title: meta.title,
        message,
        sourceKey: buildSourceKey(input.action, input.slotId, userId),
        metadata: {
          slotId: input.slotId,
          sectionName: input.sectionName,
          className: input.className,
          staffId: input.staffId,
          staffName: input.staffName,
          dayOfWeek: input.dayOfWeek,
          startTime: input.startTime,
          endTime: input.endTime,
          action: input.action,
        },
      });
    }

    // ── Send push notifications ───────────────────────────────────────
    // Group recipients by their target URL so we batch push deliveries.
    const recipientsByUrl = new Map<string, string[]>();
    for (const [userId, role] of recipients.entries()) {
      const url = getTargetUrlByRole(role);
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

      if (subscriptions.length === 0) {
        continue;
      }

      await deliverPushPayloadToSubscriptions(db, {
        subscriptions,
        payload: {
          title: meta.title,
          body: message,
          url,
          tag: `timetable-slot:${input.action}:${input.slotId}`,
          type: `timetable-slot-${input.action}`,
          metadata: {
            slotId: input.slotId,
            action: input.action,
          },
        },
      });
    }
  } catch (error) {
    // Never let notification failures break the main action.
    console.error("Failed to send timetable slot notifications", {
      action: input.action,
      slotId: input.slotId,
      error,
    });
  }
}

/**
 * Helper to fetch the data needed for notifications from a timetable slot.
 * Call this BEFORE deleting a slot (since the record won't exist afterward).
 */
export async function fetchSlotNotificationData(
  db: PrismaClient,
  slotId: string,
  schoolId: string,
) {
  const slot = await db.timetable.findFirst({
    where: { id: slotId, schoolId },
    select: {
      id: true,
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
          name: true,
          class: { select: { name: true } },
          enrollments: {
            where: { status: "ACTIVE" },
            select: {
              student: {
                select: { userId: true },
              },
            },
          },
        },
      },
    },
  });

  if (!slot) {
    return null;
  }

  return {
    slotId: slot.id,
    sectionName: slot.section.name,
    className: slot.section.class.name,
    staffId: slot.staff.id,
    staffName: slot.staff.name,
    staffUserId: slot.staff.userId,
    dayOfWeek: slot.dayOfWeek,
    startTime: slot.startTime,
    endTime: slot.endTime,
    enrolledStudentUserIds: slot.section.enrollments
      .map((e) => e.student.userId)
      .filter((id): id is string => id != null),
  };
}
