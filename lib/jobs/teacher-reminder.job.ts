import type { PrismaClient } from "@/app/generated/prisma/client";
import { DayOfWeek, EnrollmentStatus, UserRole } from "@/app/generated/prisma/enums";
import { APP_TIME_ZONE } from "@/lib/app-time";
import { createNotification } from "@/lib/notifications/notifications";
import { prisma } from "@/lib/prisma/client";
import { deliverPushPayloadToSubscriptions } from "@/lib/push/delivery";
import { timeToMinutes } from "@/lib/time";
import { resolveEffectiveTimeZone } from "@/lib/time-zone";

const WEEKDAY_SHORT_TO_DAY: Record<string, DayOfWeek> = {
  Sun: DayOfWeek.SUN,
  Mon: DayOfWeek.MON,
  Tue: DayOfWeek.TUE,
  Wed: DayOfWeek.WED,
  Thu: DayOfWeek.THU,
  Fri: DayOfWeek.FRI,
  Sat: DayOfWeek.SAT,
};

function getTargetScheduleContext(
  now: Date,
  leadMinutes: number,
  timeZone: string,
) {
  const target = new Date(now.getTime() + leadMinutes * 60_000);
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(target);

  const weekdayShort =
    parts.find((part) => part.type === "weekday")?.value ?? "Mon";
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  const hour = Number(parts.find((part) => part.type === "hour")?.value ?? "0");
  const minute = Number(
    parts.find((part) => part.type === "minute")?.value ?? "0",
  );

  return {
    dayOfWeek: WEEKDAY_SHORT_TO_DAY[weekdayShort] ?? DayOfWeek.MON,
    targetMinutes: hour * 60 + minute,
    dateKey: `${year}-${month}-${day}`,
  };
}

type DueSlot = {
  id: string;
  startTime: string;
  staffId: string;
  sectionId: string;
  dateKey: string;
  dayOfWeek: DayOfWeek;
  targetMinutes: number;
  timeZone: string;
};

export type TeacherReminderDispatchSummary = {
  success: true;
  scanned: number;
  dueSlots: number;
  sentCount: number;
  skippedCount: number;
  removedSubscriptionCount: number;
  failedPushCount: number;
  leadMinutes: number;
  timeZone: string;
  evaluatedTimeZones: number;
  evaluatedContexts: Array<{
    timeZone: string;
    dayOfWeek: DayOfWeek;
    targetMinutes: number;
    dateKey: string;
  }>;
};

async function sendReminderToUser(
  db: PrismaClient,
  input: {
    userId: string;
    sectionId: string;
    slotId: string;
    staffId: string;
    dateKey: string;
    leadMinutes: number;
    role: "teacher" | "student";
    sectionName: string;
    className: string;
  },
) {
  const sourceKey = `${input.role}-timetable-reminder:${input.slotId}:${input.dateKey}:${input.userId}`;
  const exists = await db.notification.findUnique({
    where: { sourceKey },
    select: { id: true },
  });

  if (exists) {
    return { sentCount: 0, skippedCount: 1, removedCount: 0, failedCount: 0 };
  }

  const title = "Class reminder";
  const message = `${input.sectionName} (${input.className}) starts in ${input.leadMinutes} min.`;
  const notificationType =
    input.role === "teacher"
      ? "TEACHER_TIMETABLE_REMINDER"
      : "STUDENT_TIMETABLE_REMINDER";

  await createNotification(db, {
    userId: input.userId,
    type: notificationType,
    title,
    message,
    sourceKey,
    metadata: {
      slotId: input.slotId,
      sectionId: input.sectionId,
      staffId: input.staffId,
      dateKey: input.dateKey,
      role: input.role,
    },
  });

  const subscriptions = await db.pushSubscription.findMany({
    where: { userId: input.userId },
    select: {
      endpoint: true,
      p256dh: true,
      auth: true,
    },
  });

  const delivery = await deliverPushPayloadToSubscriptions(db, {
    subscriptions,
    payload: {
      title,
      body: message,
      url: input.role === "teacher" ? "/teacher/dashboard" : "/student/dashboard",
      tag: sourceKey,
      type: `${input.role}-timetable-reminder`,
      metadata: {
        slotId: input.slotId,
        sectionId: input.sectionId,
        staffId: input.staffId,
        dateKey: input.dateKey,
      },
    },
  });

  return {
    sentCount: delivery.sentCount,
    skippedCount: 0,
    removedCount: delivery.removedCount,
    failedCount: delivery.failedCount,
  };
}

export async function dispatchTeacherReminders(
  db: PrismaClient = prisma,
): Promise<TeacherReminderDispatchSummary> {
  const leadMinutes = Number.parseInt(
    process.env.PUSH_REMINDER_LEAD_MINUTES ?? "2",
    10,
  );
  const effectiveLeadMinutes = Number.isFinite(leadMinutes)
    ? Math.max(1, leadMinutes)
    : 2;
  const now = new Date();

  const users = await db.user.findMany({
    where: {
      role: { in: [UserRole.TEACHER, UserRole.STUDENT] },
    },
    select: {
      id: true,
      role: true,
      timeZone: true,
      staffProfile: { select: { id: true } },
      studentProfile: { select: { id: true } },
    },
  });

  const teacherIdsByTimeZone = new Map<string, string[]>();
  const studentIdsByTimeZone = new Map<string, string[]>();

  for (const user of users) {
    const timeZone = resolveEffectiveTimeZone(user.timeZone);

    if (user.role === UserRole.TEACHER && user.staffProfile?.id) {
      const existing = teacherIdsByTimeZone.get(timeZone);
      if (existing) {
        existing.push(user.staffProfile.id);
      } else {
        teacherIdsByTimeZone.set(timeZone, [user.staffProfile.id]);
      }
    }

    if (user.role === UserRole.STUDENT && user.studentProfile?.id) {
      const existing = studentIdsByTimeZone.get(timeZone);
      if (existing) {
        existing.push(user.studentProfile.id);
      } else {
        studentIdsByTimeZone.set(timeZone, [user.studentProfile.id]);
      }
    }
  }

  const dueSlots: DueSlot[] = [];
  const evaluatedContexts: Array<{
    timeZone: string;
    dayOfWeek: DayOfWeek;
    targetMinutes: number;
    dateKey: string;
  }> = [];
  let scanned = 0;

  for (const [timeZone, staffIds] of teacherIdsByTimeZone) {
    const context = getTargetScheduleContext(
      now,
      effectiveLeadMinutes,
      timeZone,
    );
    evaluatedContexts.push({
      timeZone,
      dayOfWeek: context.dayOfWeek,
      targetMinutes: context.targetMinutes,
      dateKey: context.dateKey,
    });

    const slots = await db.timetable.findMany({
      where: {
        staffId: { in: staffIds },
        dayOfWeek: context.dayOfWeek,
      },
      select: {
        id: true,
        startTime: true,
        staffId: true,
        sectionId: true,
      },
    });

    scanned += slots.length;

    for (const slot of slots) {
      if (timeToMinutes(slot.startTime) !== context.targetMinutes) {
        continue;
      }

      dueSlots.push({
        ...slot,
        dateKey: context.dateKey,
        dayOfWeek: context.dayOfWeek,
        targetMinutes: context.targetMinutes,
        timeZone,
      });
    }
  }

  const studentDueSlots: DueSlot[] = [];
  const studentRecipientsBySlot = new Map<string, string[]>();

  for (const [timeZone, studentIds] of studentIdsByTimeZone) {
    const context = getTargetScheduleContext(
      now,
      effectiveLeadMinutes,
      timeZone,
    );
    evaluatedContexts.push({
      timeZone,
      dayOfWeek: context.dayOfWeek,
      targetMinutes: context.targetMinutes,
      dateKey: context.dateKey,
    });

    const slots = await db.timetable.findMany({
      where: {
        dayOfWeek: context.dayOfWeek,
        section: {
          enrollments: {
            some: {
              status: EnrollmentStatus.ACTIVE,
              studentId: { in: studentIds },
            },
          },
        },
      },
      select: {
        id: true,
        startTime: true,
        staffId: true,
        sectionId: true,
      },
    });

    scanned += slots.length;

    const candidateDueSlots = slots.filter(
      (slot) => timeToMinutes(slot.startTime) === context.targetMinutes,
    );

    if (candidateDueSlots.length === 0) {
      continue;
    }

    const enrollmentRows = await db.enrollment.findMany({
      where: {
        status: EnrollmentStatus.ACTIVE,
        studentId: { in: studentIds },
        sectionId: { in: candidateDueSlots.map((slot) => slot.sectionId) },
      },
      select: {
        sectionId: true,
        student: { select: { userId: true } },
      },
    });

    const recipientUserIdsBySection = new Map<string, string[]>();
    for (const row of enrollmentRows) {
      if (!row.student.userId) {
        continue;
      }

      const existing = recipientUserIdsBySection.get(row.sectionId);
      if (existing) {
        existing.push(row.student.userId);
      } else {
        recipientUserIdsBySection.set(row.sectionId, [row.student.userId]);
      }
    }

    for (const slot of candidateDueSlots) {
      const recipientUserIds = recipientUserIdsBySection.get(slot.sectionId) ?? [];
      if (recipientUserIds.length === 0) {
        continue;
      }

      studentDueSlots.push({
        ...slot,
        dateKey: context.dateKey,
        dayOfWeek: context.dayOfWeek,
        targetMinutes: context.targetMinutes,
        timeZone,
      });
      studentRecipientsBySlot.set(slot.id, [...new Set(recipientUserIds)]);
    }
  }

  const uniqueSlots = [...dueSlots, ...studentDueSlots];
  const uniqueDateKeys = [...new Set(uniqueSlots.map((slot) => slot.dateKey))];
  const cancellationRows =
    uniqueSlots.length > 0 && uniqueDateKeys.length > 0
      ? await db.timetableCancellation.findMany({
          where: {
            timetableId: { in: uniqueSlots.map((slot) => slot.id) },
            cancelDate: {
              in: uniqueDateKeys.map(
                (dateKey) => new Date(`${dateKey}T00:00:00.000Z`),
              ),
            },
          },
          select: {
            timetableId: true,
            cancelDate: true,
          },
        })
      : [];
  const cancelledSlotKeys = new Set(
    cancellationRows.map((row) => {
      const dateKey = row.cancelDate.toISOString().slice(0, 10);
      return `${row.timetableId}:${dateKey}`;
    }),
  );

  const activeTeacherDueSlots = dueSlots.filter(
    (slot) => !cancelledSlotKeys.has(`${slot.id}:${slot.dateKey}`),
  );
  const activeStudentDueSlots = studentDueSlots.filter(
    (slot) => !cancelledSlotKeys.has(`${slot.id}:${slot.dateKey}`),
  );
  const activeSlots = [...activeTeacherDueSlots, ...activeStudentDueSlots];
  const staffIds = [...new Set(activeSlots.map((slot) => slot.staffId))];
  const sectionIds = [...new Set(activeSlots.map((slot) => slot.sectionId))];

  const [staffDetailRows, sectionRows] = await Promise.all([
    db.staff.findMany({
      where: { id: { in: staffIds } },
      select: {
        id: true,
        userId: true,
      },
    }),
    db.section.findMany({
      where: { id: { in: sectionIds } },
      select: {
        id: true,
        name: true,
        class: { select: { name: true } },
      },
    }),
  ]);

  const staffById = new Map(staffDetailRows.map((staff) => [staff.id, staff]));
  const sectionById = new Map(
    sectionRows.map((section) => [section.id, section]),
  );

  let sentCount = 0;
  let skippedCount = 0;
  let removedSubscriptionCount = 0;
  let failedPushCount = 0;

  for (const slot of activeTeacherDueSlots) {
    const staff = staffById.get(slot.staffId);
    const section = sectionById.get(slot.sectionId);

    if (!staff || !staff.userId || !section) {
      skippedCount += 1;
      continue;
    }

    const result = await sendReminderToUser(db, {
      role: "teacher",
      userId: staff.userId,
      sectionId: section.id,
      sectionName: section.name,
      className: section.class.name,
      slotId: slot.id,
      staffId: staff.id,
      dateKey: slot.dateKey,
      leadMinutes: effectiveLeadMinutes,
    });

    sentCount += result.sentCount;
    skippedCount += result.skippedCount;
    removedSubscriptionCount += result.removedCount;
    failedPushCount += result.failedCount;
  }

  for (const slot of activeStudentDueSlots) {
    const section = sectionById.get(slot.sectionId);
    const recipientUserIds = studentRecipientsBySlot.get(slot.id) ?? [];

    if (!section || recipientUserIds.length === 0) {
      skippedCount += 1;
      continue;
    }

    for (const userId of recipientUserIds) {
      const result = await sendReminderToUser(db, {
        role: "student",
        userId,
        sectionId: section.id,
        sectionName: section.name,
        className: section.class.name,
        slotId: slot.id,
        staffId: slot.staffId,
        dateKey: slot.dateKey,
        leadMinutes: effectiveLeadMinutes,
      });

      sentCount += result.sentCount;
      skippedCount += result.skippedCount;
      removedSubscriptionCount += result.removedCount;
      failedPushCount += result.failedCount;
    }
  }

  return {
    success: true,
    scanned,
    dueSlots: activeSlots.length,
    sentCount,
    skippedCount,
    removedSubscriptionCount,
    failedPushCount,
    leadMinutes: effectiveLeadMinutes,
    timeZone: APP_TIME_ZONE,
    evaluatedTimeZones:
      teacherIdsByTimeZone.size + studentIdsByTimeZone.size,
    evaluatedContexts,
  };
}
