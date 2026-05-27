import { DayOfWeek } from "@/app/generated/prisma/enums";
import type { PrismaClient } from "@/app/generated/prisma/client";
import { activeTimetableWhereForDate } from "@/lib/timetable-effective";

export function toUtcMidnight(date: Date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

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

export async function hasActiveClassForSectionOnDate(
  db: PrismaClient,
  input: {
    schoolId: string;
    sectionId: string;
    date: Date;
    staffId?: string;
  },
) {
  const state = await getAttendanceClassStateForSectionOnDate(db, input);
  return state.hasActiveClass;
}

export async function getAttendanceClassStateForSectionOnDate(
  db: PrismaClient,
  input: {
    schoolId: string;
    sectionId: string;
    date: Date;
    staffId?: string;
  },
) {
  const targetDate = toUtcMidnight(input.date);
  const dayOfWeek = dayOfWeekFromUtcDate(targetDate);

  const [regularSlots, replacements] = await Promise.all([
    db.timetable.findMany({
      where: {
        schoolId: input.schoolId,
        sectionId: input.sectionId,
        dayOfWeek,
        ...activeTimetableWhereForDate(targetDate),
        ...(input.staffId ? { staffId: input.staffId } : {}),
      },
      select: {
        id: true,
        cancellations: {
          where: { cancelDate: targetDate },
          select: { id: true },
        },
      },
    }),
    db.replacementClass.findMany({
      where: {
        schoolId: input.schoolId,
        sectionId: input.sectionId,
        replacementDate: targetDate,
        ...(input.staffId ? { staffId: input.staffId } : {}),
      },
      select: { id: true },
    }),
  ]);

  const hasRegularNonCancelled = regularSlots.some(
    (slot) => slot.cancellations.length === 0,
  );
  const hasRegularClass = regularSlots.length > 0;
  const hasCancelledRegularClass = regularSlots.some(
    (slot) => slot.cancellations.length > 0,
  );
  const hasReplacementClass = replacements.length > 0;
  const requiresLeaveStatus =
    hasRegularClass &&
    hasCancelledRegularClass &&
    !hasRegularNonCancelled &&
    !hasReplacementClass;

  return {
    hasActiveClass: hasRegularNonCancelled || hasReplacementClass,
    canMarkAttendance:
      hasRegularNonCancelled || hasReplacementClass || requiresLeaveStatus,
    requiresLeaveStatus,
    hasReplacementClass,
  };
}
