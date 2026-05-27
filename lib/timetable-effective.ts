import { DayOfWeek } from "@/app/generated/prisma/enums";

type EffectiveTimetableSlot = {
  sectionId: string;
  dayOfWeek: DayOfWeek;
  effectiveFrom: Date | null;
  effectiveTo: Date | null;
};

export function activeTimetableWhereForDate(date: Date) {
  return {
    AND: [
      {
        OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: date } }],
      },
      {
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: date } }],
      },
    ],
  };
}

export function timetableOverlapsDateRangeWhere(startDate: Date, endDate: Date) {
  return {
    AND: [
      {
        OR: [{ effectiveFrom: null }, { effectiveFrom: { lte: endDate } }],
      },
      {
        OR: [{ effectiveTo: null }, { effectiveTo: { gte: startDate } }],
      },
    ],
  };
}

export function getPreviousUtcDay(date: Date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - 1),
  );
}

function dayOfWeekFromUtcDate(date: Date) {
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

function isActiveOnDate(slot: EffectiveTimetableSlot, date: Date) {
  return (
    (!slot.effectiveFrom || slot.effectiveFrom <= date) &&
    (!slot.effectiveTo || slot.effectiveTo >= date)
  );
}

export function buildTimetableDateMap(
  slots: EffectiveTimetableSlot[],
  input: { daysArray: number[]; month: number; year: number },
) {
  const map: Record<string, Set<number>> = {};

  for (const day of input.daysArray) {
    const date = new Date(Date.UTC(input.year, input.month - 1, day));
    const dayOfWeek = dayOfWeekFromUtcDate(date);

    for (const slot of slots) {
      if (slot.dayOfWeek !== dayOfWeek || !isActiveOnDate(slot, date)) {
        continue;
      }

      map[slot.sectionId] ??= new Set();
      map[slot.sectionId].add(day);
    }
  }

  return map;
}
