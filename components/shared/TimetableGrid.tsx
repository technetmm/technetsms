"use client";

import { DayOfWeek } from "@/app/generated/prisma/enums";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLocale, useTranslations } from "next-intl";
import { useTimetableNowContext } from "@/hooks/use-timetable-now-context";
import { TimetableSlotCard } from "./timetable-slot-card";
import { formatTimetableTime } from "@/lib/formatter";

type TimetableSlot = {
  id: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  room: string | null;
  section: {
    id: string;
    name: string;
    class: { name: string };
  };
};

const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

// Generate time slots dynamically based on timetable data
const generateTimeSlots = (slots: TimetableSlot[]) => {
  if (slots.length === 0) return [];

  // Get all unique start times from timetable slots
  const startTimes = slots.map((slot) => slot.startTime);
  const uniqueStartTimes = Array.from(new Set(startTimes)).sort();

  return uniqueStartTimes;
};

export function TimetableGrid({
  slots,
  timeZone,
}: {
  slots: TimetableSlot[];
  timeZone?: string;
}) {
  const t = useTranslations("TeacherSite.dashboard.timetable");
  const boardT = useTranslations("SchoolEntities.timetable.board");
  const locale = useLocale();

  const dayLabel = (day: DayOfWeek) => {
    const key = day.toLowerCase() as
      | "mon"
      | "tue"
      | "wed"
      | "thu"
      | "fri"
      | "sat"
      | "sun";
    return boardT(`days.${key}`);
  };

  // Generate dynamic time slots based on actual timetable data
  const timeSlots = generateTimeSlots(slots);

  // Group slots by day and sort by time
  const byDay = new Map<DayOfWeek, TimetableSlot[]>(
    DAYS.map((day) => [
      day,
      slots
        .filter((slot) => slot.dayOfWeek === day)
        .sort((a, b) => a.startTime.localeCompare(b.startTime)),
    ]),
  );
  const nowContext = useTimetableNowContext(timeZone);

  // Function to get slots for a specific time slot
  const getSlotsForTimeSlot = (day: DayOfWeek, timeSlot: string) => {
    const daySlots = byDay.get(day) || [];
    return daySlots.filter((slot) => slot.startTime === timeSlot);
  };

  return (
    <div id="timetable-grid" className="rounded-lg border bg-background p-4">
      <div className="mb-4 flex items-center justify-between gap-4">
        <div>
          <h3 className="text-sm font-medium">{t("title")}</h3>
          <p className="text-xs text-muted-foreground">{t("description")}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Badge variant="outline" className="text-[11px]">
            {boardT("activeDay", {
              day: dayLabel(nowContext?.dayOfWeek ?? "MON"),
            })}
          </Badge>
          <div className="flex gap-2">
            <Button asChild variant="outline" size="sm">
              <Link href="/teacher/timetable">{t("viewFullTimetable")}</Link>
            </Button>
          </div>
        </div>
      </div>
      <div>
        {slots.length === 0 ? (
          <p className="rounded-md border border-dashed bg-background/60 p-6 text-center text-sm text-muted-foreground">
            {t("empty")}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <div className="min-w-200">
              {/* Calendar Grid Header */}
              <div className="grid grid-cols-8 gap-1 border-b pb-2 mb-2">
                <div className="text-xs font-medium text-muted-foreground p-2">
                  Time
                </div>
                {DAYS.map((day) => (
                  <div
                    key={day}
                    className={cn(
                      "text-xs font-medium text-center p-2",
                      nowContext?.dayOfWeek === day
                        ? "text-foreground font-semibold"
                        : "text-muted-foreground",
                    )}
                  >
                    <div>{dayLabel(day)}</div>
                    {nowContext?.dayOfWeek === day && (
                      <span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mt-1" />
                    )}
                  </div>
                ))}
              </div>

              {/* Calendar Grid Body */}
              <div className="space-y-1">
                {timeSlots.map((timeSlot) => (
                  <div key={timeSlot} className="grid grid-cols-8 gap-1">
                    {/* Time label */}
                    <div className="text-sm text-muted-foreground p-2 font-medium flex justify-center items-center border-b">
                      {formatTimetableTime(timeSlot, locale)}
                    </div>

                    {/* Day columns */}
                    {DAYS.map((day) => {
                      const slotsForTimeSlot = getSlotsForTimeSlot(
                        day,
                        timeSlot,
                      );
                      const isCurrentTime =
                        nowContext &&
                        nowContext.dayOfWeek === day &&
                        Math.floor(nowContext.nowMinutes / 60) ===
                          parseInt(timeSlot.split(":")[0]);

                      return (
                        <div
                          key={`${day}-${timeSlot}`}
                          className={cn(
                            "min-h-15 p-1 border border-gray-100 dark:border-gray-800",
                            isCurrentTime &&
                              "bg-blue-50 dark:bg-blue-950/20 border-blue-200 dark:border-blue-800",
                          )}
                        >
                          {slotsForTimeSlot.length > 0 ? (
                            <div className="space-y-1">
                              {slotsForTimeSlot.map((slot) => (
                                <TimetableSlotCard
                                  key={slot.id}
                                  slot={slot}
                                  timeZone={timeZone}
                                />
                              ))}
                            </div>
                          ) : (
                            <div className="h-full flex items-center justify-center">
                              <div className="w-full h-px bg-gray-200 dark:bg-gray-700" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
