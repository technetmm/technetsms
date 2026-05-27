import {
  ClassSessionSource,
  ClassSessionStatus,
  DayOfWeek,
} from "@/app/generated/prisma/enums";
import type { Prisma, PrismaClient } from "@/app/generated/prisma/client";
import { logAction } from "@/lib/audit-log";
import { activeTimetableWhereForDate } from "@/lib/timetable-effective";
import { emitDomainEvent } from "@/lib/modules/events/domain-events";
import {
  sessionRangeToUtc,
  startOfUtcDay,
} from "@/lib/modules/timezone/timezone.service";

type Db = PrismaClient | Prisma.TransactionClient;

function dayOfWeekFromUtcDate(date: Date): DayOfWeek {
  const days: DayOfWeek[] = [
    DayOfWeek.SUN,
    DayOfWeek.MON,
    DayOfWeek.TUE,
    DayOfWeek.WED,
    DayOfWeek.THU,
    DayOfWeek.FRI,
    DayOfWeek.SAT,
  ];
  return days[date.getUTCDay()] ?? DayOfWeek.MON;
}

async function getTenantTimeZone(db: Db, schoolId: string) {
  const owner = await db.user.findFirst({
    where: { schoolId, isSchoolOwner: true },
    select: { timeZone: true },
  });
  return owner?.timeZone ?? null;
}

export async function findOperationalSessionForAttendance(
  db: Db,
  input: {
    schoolId: string;
    sectionId: string;
    date: Date;
    staffId?: string;
  },
) {
  const sessionDate = startOfUtcDay(input.date);
  const existing = await db.classSession.findFirst({
    where: {
      schoolId: input.schoolId,
      sectionId: input.sectionId,
      sessionDate,
      ...(input.staffId
        ? {
            OR: [
              { actualStaffId: input.staffId },
              { scheduledStaffId: input.staffId },
            ],
          }
        : {}),
    },
    orderBy: [{ source: "asc" }, { startAt: "asc" }],
  });

  if (existing) return existing;

  return createSessionFromScheduleForDate(db, input);
}

export async function createSessionFromScheduleForDate(
  db: Db,
  input: {
    schoolId: string;
    sectionId: string;
    date: Date;
    staffId?: string;
    actorId?: string | null;
  },
) {
  const sessionDate = startOfUtcDay(input.date);
  const replacement = await db.replacementClass.findFirst({
    where: {
      schoolId: input.schoolId,
      sectionId: input.sectionId,
      replacementDate: sessionDate,
      ...(input.staffId ? { staffId: input.staffId } : {}),
    },
    select: {
      timetableId: true,
      sectionId: true,
      staffId: true,
      startTime: true,
      endTime: true,
      section: { select: { branchId: true } },
    },
  });

  const timeZone = await getTenantTimeZone(db, input.schoolId);
  if (replacement) {
    const { startAt, endAt } = sessionRangeToUtc({
      date: sessionDate,
      startTime: replacement.startTime,
      endTime: replacement.endTime,
      timeZone,
    });

    return db.classSession.upsert({
      where: {
        schoolId_timetableId_sessionDate_source: {
          schoolId: input.schoolId,
          timetableId: replacement.timetableId,
          sessionDate,
          source: ClassSessionSource.REPLACEMENT,
        },
      },
      create: {
        schoolId: input.schoolId,
        branchId: replacement.section.branchId,
        timetableId: replacement.timetableId,
        sectionId: replacement.sectionId,
        scheduledStaffId: replacement.staffId,
        actualStaffId: replacement.staffId,
        sessionDate,
        startAt,
        endAt,
        status: ClassSessionStatus.SCHEDULED,
        source: ClassSessionSource.REPLACEMENT,
        createdById: input.actorId ?? null,
      },
      update: {},
    });
  }

  const dayOfWeek = dayOfWeekFromUtcDate(sessionDate);
  const timetable = await db.timetable.findFirst({
    where: {
      schoolId: input.schoolId,
      sectionId: input.sectionId,
      dayOfWeek,
      ...activeTimetableWhereForDate(sessionDate),
      ...(input.staffId ? { staffId: input.staffId } : {}),
    },
    select: {
      id: true,
      staffId: true,
      sectionId: true,
      startTime: true,
      endTime: true,
      cancellations: {
        where: { cancelDate: sessionDate },
        select: { id: true, reason: true },
      },
      section: { select: { branchId: true } },
    },
  });

  if (!timetable) return null;

  const { startAt, endAt } = sessionRangeToUtc({
    date: sessionDate,
    startTime: timetable.startTime,
    endTime: timetable.endTime,
    timeZone,
  });
  const cancelled = timetable.cancellations[0] ?? null;

  return db.classSession.upsert({
    where: {
      schoolId_timetableId_sessionDate_source: {
        schoolId: input.schoolId,
        timetableId: timetable.id,
        sessionDate,
        source: ClassSessionSource.TIMETABLE,
      },
    },
    create: {
      schoolId: input.schoolId,
      branchId: timetable.section.branchId,
      timetableId: timetable.id,
      sectionId: timetable.sectionId,
      scheduledStaffId: timetable.staffId,
      sessionDate,
      startAt,
      endAt,
      status: cancelled
        ? ClassSessionStatus.CANCELLED
        : ClassSessionStatus.SCHEDULED,
      source: ClassSessionSource.TIMETABLE,
      cancellationReason: cancelled?.reason ?? null,
      createdById: input.actorId ?? null,
    },
    update: {
      status: cancelled
        ? ClassSessionStatus.CANCELLED
        : ClassSessionStatus.SCHEDULED,
      cancellationReason: cancelled?.reason ?? null,
    },
  });
}

export async function completeClassSession(
  db: PrismaClient,
  input: {
    schoolId: string;
    sessionId: string;
    actorId: string;
    actualStaffId?: string | null;
  },
) {
  const session = await db.classSession.findFirst({
    where: { id: input.sessionId, schoolId: input.schoolId },
    select: { id: true, status: true, scheduledStaffId: true },
  });
  if (!session) throw new Error("Class session not found.");
  if (
    session.status === ClassSessionStatus.CANCELLED ||
    session.status === ClassSessionStatus.RESCHEDULED
  ) {
    throw new Error("Only active sessions can be completed.");
  }
  if (session.status === ClassSessionStatus.COMPLETED) return session;

  const completed = await db.classSession.update({
    where: { id: session.id },
    data: {
      status: ClassSessionStatus.COMPLETED,
      completedAt: new Date(),
      actualStaffId: input.actualStaffId ?? session.scheduledStaffId,
    },
  });

  await logAction({
    action: "COMPLETE",
    entity: "ClassSession",
    entityId: completed.id,
    schoolId: input.schoolId,
    userId: input.actorId,
  });
  await emitDomainEvent("session.completed", {
    schoolId: input.schoolId,
    actorId: input.actorId,
    entityId: completed.id,
  });

  return completed;
}
