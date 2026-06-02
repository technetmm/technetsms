import { APP_TIME_ZONE } from "@/lib/app-time";

export function startOfUtcDay(date: Date) {
  return new Date(
    Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()),
  );
}

export function startOfUtcMonth(date: Date) {
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1));
}

export function endOfUtcMonthExclusive(month: Date) {
  return new Date(Date.UTC(month.getUTCFullYear(), month.getUTCMonth() + 1, 1));
}

function getTimeZoneOffsetMs(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);

  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((part) => part.type === type)?.value);

  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );

  return asUtc - date.getTime();
}

export function localDateTimeToUtc(input: {
  date: Date;
  time: string;
  timeZone?: string | null;
}) {
  const [hour, minute] = input.time.split(":").map(Number);
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) {
    throw new Error("Invalid time value.");
  }

  const timeZone = input.timeZone || APP_TIME_ZONE;
  const localAsUtc = Date.UTC(
    input.date.getUTCFullYear(),
    input.date.getUTCMonth(),
    input.date.getUTCDate(),
    hour,
    minute,
    0,
    0,
  );
  const firstPass = new Date(localAsUtc);
  const offset = getTimeZoneOffsetMs(firstPass, timeZone);

  return new Date(localAsUtc - offset);
}

export function sessionRangeToUtc(input: {
  date: Date;
  startTime: string;
  endTime: string;
  timeZone?: string | null;
}) {
  const startAt = localDateTimeToUtc({
    date: input.date,
    time: input.startTime,
    timeZone: input.timeZone,
  });
  const endAt = localDateTimeToUtc({
    date: input.date,
    time: input.endTime,
    timeZone: input.timeZone,
  });

  if (endAt <= startAt) {
    throw new Error("Session end time must be after start time.");
  }

  return { startAt, endAt };
}

export function durationHours(startAt: Date, endAt: Date) {
  return Math.max(0, (endAt.getTime() - startAt.getTime()) / 3_600_000);
}

export function isValidIanaTimeZone(value: string | null | undefined) {
  const timeZone = value?.trim();
  if (!timeZone) {
    return false;
  }

  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

export function normalizeTimeZone(value: string | null | undefined) {
  const timeZone = value?.trim() ?? "";
  return isValidIanaTimeZone(timeZone) ? timeZone : null;
}

export function resolveEffectiveTimeZone(value: string | null | undefined) {
  return normalizeTimeZone(value) ?? APP_TIME_ZONE;
}

