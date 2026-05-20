import { Currency, Gender } from "@/app/generated/prisma/enums";
import { DayOfWeek } from "@/app/generated/prisma/enums";

export const dateFormatter = (
  locale: string,
  options?: Intl.DateTimeFormatOptions,
) =>
  new Intl.DateTimeFormat(
    locale,
    options || {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      formatMatcher: "best fit",
    },
  );

export const numberFormatter = (
  locale: string,
  options?: Intl.NumberFormatOptions,
) => new Intl.NumberFormat(locale, options);

export const currencyFormatter = (
  locale: string,
  options?: Intl.NumberFormatOptions,
) =>
  new Intl.NumberFormat(
    locale,
    options || {
      style: "currency",
      currency: "USD",
    },
  );

export const percentFormatter = (
  locale: string,
  options?: Intl.NumberFormatOptions,
) => new Intl.NumberFormat(locale, options || { style: "percent" });

export const dateFormatterWithTime = (
  locale: string,
  options?: Intl.DateTimeFormatOptions,
) =>
  new Intl.DateTimeFormat(
    locale,
    options || {
      dateStyle: "long",
      timeStyle: "short",
    },
  );

export const dateTimeFormatter = (
  locale: string,
  options?: Intl.DateTimeFormatOptions,
) =>
  new Intl.DateTimeFormat(
    locale,
    options || {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      formatMatcher: "best fit",
    },
  );

export const dateTimeFormatterWithSeconds = (
  locale: string,
  options?: Intl.DateTimeFormatOptions,
) =>
  new Intl.DateTimeFormat(
    locale,
    options || {
      dateStyle: "long",
      timeStyle: "short",
      second: "numeric",
    },
  );

const TIME_24H_PATTERN = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const timetableTimeFormatters = new Map<string, Intl.DateTimeFormat>();
const DAY_ORDER: DayOfWeek[] = [
  DayOfWeek.MON,
  DayOfWeek.TUE,
  DayOfWeek.WED,
  DayOfWeek.THU,
  DayOfWeek.FRI,
  DayOfWeek.SAT,
  DayOfWeek.SUN,
];

function getTimetableTimeFormatter(
  locale: string,
  timeZone?: string,
  options?: Intl.DateTimeFormatOptions,
) {
  const formatterOptions = options || {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    ...(timeZone ? { timeZone } : {}),
  };
  const cacheKey = `${locale}:${JSON.stringify(formatterOptions)}`;
  let formatter = timetableTimeFormatters.get(cacheKey);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(locale, formatterOptions);
    timetableTimeFormatters.set(cacheKey, formatter);
  }
  return formatter;
}

function parse24HourTime(value: string) {
  if (!TIME_24H_PATTERN.test(value)) {
    return null;
  }
  const [hours, minutes] = value.split(":").map((part) => Number(part));
  return { hours, minutes };
}

export function formatTimetableTime(value: string, locale: string) {
  const parsed = parse24HourTime(value);
  if (!parsed) {
    return value;
  }
  const date = new Date(2000, 0, 1, parsed.hours, parsed.minutes, 0, 0);
  return getTimetableTimeFormatter(locale).format(date);
}

export function formatTimetableTimeRange(
  start: string,
  end: string,
  locale: string,
  timeZone?: string,
) {
  return `${formatTimetableTimeWithTimeZone(start, locale, timeZone)} - ${formatTimetableTimeWithTimeZone(end, locale, timeZone)}`;
}

export function formatTimetableTimeWithTimeZone(
  value: string,
  locale: string,
  timeZone?: string,
) {
  const parsed = parse24HourTime(value);
  if (!parsed) {
    return value;
  }

  // Create a date for today at the specified time
  const now = new Date();
  const date = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    parsed.hours,
    parsed.minutes,
    0,
    0,
  );

  return getTimetableTimeFormatter(locale, timeZone).format(date);
}

export function formatUserDateTime(
  value: Date | string,
  locale: string,
  timeZone?: string,
  options?: Intl.DateTimeFormatOptions,
) {
  const date = value instanceof Date ? value : new Date(value);
  return dateTimeFormatter(locale, {
    ...(options || {
      month: "2-digit",
      day: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    }),
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

export function formatCalendarDate(
  value: Date | string,
  locale: string,
  timeZone?: string,
  options?: Intl.DateTimeFormatOptions,
) {
  const date = value instanceof Date ? value : new Date(value);
  return dateFormatter(locale, {
    ...(options || { dateStyle: "medium" }),
    ...(timeZone ? { timeZone } : {}),
  }).format(date);
}

function getTimeZoneOffsetMinutes(timeZone: string, date: Date) {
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
  const year = Number(parts.find((part) => part.type === "year")?.value);
  const month = Number(parts.find((part) => part.type === "month")?.value);
  const day = Number(parts.find((part) => part.type === "day")?.value);
  const hour = Number(parts.find((part) => part.type === "hour")?.value);
  const minute = Number(parts.find((part) => part.type === "minute")?.value);
  const second = Number(parts.find((part) => part.type === "second")?.value);
  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  return Math.round((asUtc - date.getTime()) / 60000);
}

function normalizeWeeklyMinutes(value: number) {
  const totalWeekMinutes = DAY_ORDER.length * 24 * 60;
  return ((value % totalWeekMinutes) + totalWeekMinutes) % totalWeekMinutes;
}

function toTimeString(minutesInDay: number) {
  const hours = Math.floor(minutesInDay / 60)
    .toString()
    .padStart(2, "0");
  const minutes = (minutesInDay % 60).toString().padStart(2, "0");
  return `${hours}:${minutes}`;
}

export function convertTimetableSlotToTimeZone(
  slot: { dayOfWeek: DayOfWeek; startTime: string; endTime: string },
  sourceTimeZone: string,
  targetTimeZone: string,
) {
  const dayIndex = DAY_ORDER.indexOf(slot.dayOfWeek);
  const startParsed = parse24HourTime(slot.startTime);
  const endParsed = parse24HourTime(slot.endTime);
  if (
    dayIndex < 0 ||
    !startParsed ||
    !endParsed ||
    sourceTimeZone === targetTimeZone
  ) {
    return slot;
  }

  const referenceDate = new Date();
  const sourceOffset = getTimeZoneOffsetMinutes(sourceTimeZone, referenceDate);
  const targetOffset = getTimeZoneOffsetMinutes(targetTimeZone, referenceDate);
  const shiftMinutes = targetOffset - sourceOffset;

  const startBase =
    dayIndex * 1440 + startParsed.hours * 60 + startParsed.minutes;
  const endBase = dayIndex * 1440 + endParsed.hours * 60 + endParsed.minutes;

  const shiftedStart = normalizeWeeklyMinutes(startBase + shiftMinutes);
  const shiftedEnd = normalizeWeeklyMinutes(endBase + shiftMinutes);
  const shiftedDayIndex = Math.floor(shiftedStart / 1440);

  return {
    dayOfWeek: DAY_ORDER[shiftedDayIndex] ?? slot.dayOfWeek,
    startTime: toTimeString(shiftedStart % 1440),
    endTime: toTimeString(shiftedEnd % 1440),
  };
}

const moneyCache = new Map<string, Intl.NumberFormat>();
export const money = (currency: Currency | string) => {
  const cached = moneyCache.get(currency);
  if (cached) return cached;
  const fmt = new Intl.NumberFormat("en-US", {
    style: "currency",
    currency,
    maximumFractionDigits: 2,
  });
  moneyCache.set(currency, fmt);
  return fmt;
};

export function formatMoney(
  amount: number | string,
  currency: Currency | string,
) {
  return money(currency).format(Number(amount));
}

export function shortFormatMoney(amount: number | string) {
  const num = Number(amount);
  if (num >= 1000000) {
    return `${(num / 1000000).toFixed(1)}M`;
  }
  if (num >= 1000) {
    return `${(num / 1000).toFixed(1)}K`;
  }
  return num;
}

export function teacherNameFormatter(name: string, gender: Gender) {
  return gender === Gender.MALE ? `Sir. ${name}` : `Tr. ${name}`;
}

export function getDayOfWeekAbbreviation(day: number, month: number, year: number): string {
  const daysOfWeek = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
  const date = new Date(Date.UTC(year, month - 1, day));
  return daysOfWeek[date.getUTCDay()];
}
