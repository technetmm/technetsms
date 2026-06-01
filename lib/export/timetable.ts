import { DayOfWeek } from "@/app/generated/prisma/enums";
import {
  convertTimetableSlotToTimeZone,
  formatTimetableTime,
} from "../formatter";

const EXPORT_DAYS: DayOfWeek[] = [
  "MON",
  "TUE",
  "WED",
  "THU",
  "FRI",
  "SAT",
  "SUN",
];

type TimetableSlotLike = {
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  section: {
    name: string;
    class: {
      name: string;
    };
  };
  staff?: {
    name: string;
  } | null;
};

type TimetableGridRow = {
  startTime: string;
  endTime: string;
  cells: Record<DayOfWeek, string>;
};

export function buildTimetableGridRows(
  slots: TimetableSlotLike[],
  options?: {
    includeStaffName?: boolean;
    sourceTimeZone?: string;
    targetTimeZone?: string;
  },
): TimetableGridRow[] {
  const byRange = new Map<string, TimetableGridRow>();
  const includeStaffName = options?.includeStaffName ?? false;

  for (const slot of slots) {
    const displaySlot =
      options?.sourceTimeZone &&
      options?.targetTimeZone &&
      options.sourceTimeZone !== options.targetTimeZone
        ? {
            ...slot,
            ...convertTimetableSlotToTimeZone(
              slot,
              options.sourceTimeZone,
              options.targetTimeZone,
            ),
          }
        : slot;
    const key = `${displaySlot.startTime}|${displaySlot.endTime}`;
    if (!byRange.has(key)) {
      byRange.set(key, {
        startTime: displaySlot.startTime,
        endTime: displaySlot.endTime,
        cells: {
          MON: "",
          TUE: "",
          WED: "",
          THU: "",
          FRI: "",
          SAT: "",
          SUN: "",
        },
      });
    }

    const row = byRange.get(key)!;
    const textBase = `${displaySlot.section.name}`;
    const text = includeStaffName
      ? `${textBase}${displaySlot.staff?.name ? ` (${displaySlot.staff.name})` : ""}`
      : textBase;

    row.cells[displaySlot.dayOfWeek] = row.cells[displaySlot.dayOfWeek]
      ? `${row.cells[displaySlot.dayOfWeek]} | ${text}`
      : text;
  }

  return Array.from(byRange.values()).sort((a, b) => {
    if (a.startTime === b.startTime) return a.endTime.localeCompare(b.endTime);
    return a.startTime.localeCompare(b.startTime);
  });
}

export function timetableExcelRows(rows: TimetableGridRow[], locale: string) {
  return rows.map((row) => [
    formatTimetableTime(row.startTime, locale),
    formatTimetableTime(row.endTime, locale),
    ...EXPORT_DAYS.map((day) => row.cells[day] || ""),
  ]);
}

export function timetablePdfRows(rows: TimetableGridRow[], locale: string) {
  return rows.map((row) => [
    formatTimetableTime(row.startTime, locale),
    formatTimetableTime(row.endTime, locale),
    ...EXPORT_DAYS.map((day) => row.cells[day] || "-"),
  ]);
}

export function timetableHeaders() {
  return ["Start Time", "End Time", ...EXPORT_DAYS];
}
