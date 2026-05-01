import { getBrowserTimezone } from "./browser-timezone";

export function toUTC(date: Date): Date {
  return new Date(date.getTime() + date.getTimezoneOffset() * 60 * 1000);
}

export function toLocal(date: Date, timezone?: string): Date {
  const tz = timezone || getBrowserTimezone();
  return new Date(date.toLocaleString("en-US", { timeZone: tz }));
}

export function formatInTimezone(
  date: Date,
  options: Intl.DateTimeFormatOptions,
  timezone?: string
): string {
  const tz = timezone || getBrowserTimezone();
  return new Intl.DateTimeFormat("en-US", {
    ...options,
    timeZone: tz,
  }).format(date);
}

export function formatTime(date: Date, timezone?: string): string {
  return formatInTimezone(
    date,
    {
      hour: "numeric",
      minute: "numeric",
      hour12: true,
    },
    timezone
  );
}

export function formatDate(date: Date, timezone?: string): string {
  return formatInTimezone(
    date,
    {
      year: "numeric",
      month: "short",
      day: "numeric",
    },
    timezone
  );
}

export function formatDateTime(date: Date, timezone?: string): string {
  return formatInTimezone(
    date,
    {
      year: "numeric",
      month: "short",
      day: "numeric",
      hour: "numeric",
      minute: "numeric",
      hour12: true,
    },
    timezone
  );
}

export function getDayOfWeek(date: Date): number {
  return date.getDay();
}

export function isToday(date: Date, timezone?: string): boolean {
  const today = new Date();
  const localDate = timezone ? toLocal(date, timezone) : date;
  const localToday = timezone ? toLocal(today, timezone) : today;
  
  return (
    localDate.getDate() === localToday.getDate() &&
    localDate.getMonth() === localToday.getMonth() &&
    localDate.getFullYear() === localToday.getFullYear()
  );
}

export function isCurrentTimeInRange(
  startTime: string,
  endTime: string,
  timezone?: string
): boolean {
  const now = timezone ? toLocal(new Date(), timezone) : new Date();
  const currentTime = now.getHours() * 60 + now.getMinutes();
  
  const [startHour, startMin] = startTime.split(":").map(Number);
  const [endHour, endMin] = endTime.split(":").map(Number);
  const startMinutes = startHour * 60 + startMin;
  const endMinutes = endHour * 60 + endMin;
  
  return currentTime >= startMinutes && currentTime <= endMinutes;
}
