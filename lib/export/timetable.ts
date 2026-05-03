import { DayOfWeek } from "@/app/generated/prisma/enums";
import { formatTimetableTime } from "../formatter";

const EXPORT_DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT"];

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
  options?: { includeStaffName?: boolean },
): TimetableGridRow[] {
  const byRange = new Map<string, TimetableGridRow>();
  const includeStaffName = options?.includeStaffName ?? false;

  for (const slot of slots) {
    const key = `${slot.startTime}|${slot.endTime}`;
    if (!byRange.has(key)) {
      byRange.set(key, {
        startTime: slot.startTime,
        endTime: slot.endTime,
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
    const textBase = `${slot.section.name}`;
    const text = includeStaffName
      ? `${textBase}${slot.staff?.name ? ` (${slot.staff.name})` : ""}`
      : textBase;

    row.cells[slot.dayOfWeek] = row.cells[slot.dayOfWeek]
      ? `${row.cells[slot.dayOfWeek]} | ${text}`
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
