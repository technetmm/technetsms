"use client";

import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import {
  convertTimetableSlotToTimeZone,
  formatCalendarDate,
  formatTimetableTimeRange,
  teacherNameFormatter,
} from "@/lib/formatter";
import {
  getTimetableSlotBackgroundClass,
  getTimetableSlotState,
} from "@/lib/timetable-highlight";
import { cn } from "@/lib/utils";
import { useLocale, useTranslations } from "next-intl";
import { useTimetableNowContext } from "@/hooks/use-timetable-now-context";
import { useCountdownTimer } from "@/hooks/use-countdown-timer";
import { Gender, type DayOfWeek } from "@/app/generated/prisma/enums";
import { APP_TIME_ZONE } from "@/lib/app-time";
import { useSession } from "next-auth/react";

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
    enrollments: {
      student: {
        id: string;
        name: string;
        gender: Gender;
      };
    }[];
  };
  staff?: {
    name: string;
    gender: Gender;
  };
  isCancelled?: boolean;
  isReplacement?: boolean;
  replacementDate?: string;
  hasPendingRequest?: boolean;
};

export function TimetableSlotCard({
  slot,
  timeZone,
  viewBy = "admin",
}: {
  slot: TimetableSlot;
  timeZone?: string;
  viewBy?: "admin" | "teacher" | "student";
}) {
  const t = useTranslations("TeacherSite.dashboard.timetable");
  const locale = useLocale();
  const nowContext = useTimetableNowContext(timeZone);
  const { startsIn, remaining } = useCountdownTimer(slot, timeZone);
  const slotState = nowContext
    ? getTimetableSlotState(slot, nowContext)
    : "default";
  const replacementDateLabel = slot.replacementDate
    ? formatCalendarDate(`${slot.replacementDate}T00:00:00`, locale, timeZone, {
        month: "2-digit",
        day: "2-digit",
        year: "numeric",
      })
    : null;
  const session = useSession();
  const url =
    session.data?.user.role === "TEACHER"
      ? "/teacher/sections/"
      : "/school/sections/";

  return (
    <Link
      href={`${url}${slot.section.id}`}
      className={cn(
        "block rounded-md border bg-background p-2 text-xs shadow-sm transition-colors hover:bg-accent/40 hover:border-primary/60 hover:ring-1 hover:ring-primary/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2",
        getTimetableSlotBackgroundClass(slotState),
        slot.isCancelled &&
          "border-red-500 hover:border-red-500 ring-red-500/20 bg-red-100/70 dark:border-red-800 dark:bg-red-950/40 hover:bg-red-100/40",
      )}
    >
      <div className="font-bold">
        {(() => {
          const displaySlot =
            timeZone && timeZone !== APP_TIME_ZONE
              ? convertTimetableSlotToTimeZone(slot, APP_TIME_ZONE, timeZone)
              : slot;

          return formatTimetableTimeRange(
            displaySlot.startTime,
            displaySlot.endTime,
            locale,
            timeZone,
          );
        })()}
      </div>
      <div className="mt-1 font-medium text-foreground">
        {slot.section.name}
      </div>
      {slot.staff && viewBy !== "teacher" && (
        <div className="mt-1 text-muted-foreground font-semibold">
          {teacherNameFormatter(slot.staff.name, slot.staff.gender)}
        </div>
      )}
      {slot.section.enrollments && viewBy !== "student" && (
        <div className="mt-1 text-muted-foreground font-medium">
          {slot.section.enrollments
            .map((enrollment) => enrollment.student.name)
            .join(", ")}
        </div>
      )}
      <div className="text-[11px] text-muted-foreground mt-1">
        {slot.section.class.name}
      </div>
      {slot.isReplacement && (
        <div className="mt-1 flex flex-wrap gap-1">
          <Badge variant="default">Replacement</Badge>
          {replacementDateLabel ? (
            <Badge variant="outline">{replacementDateLabel}</Badge>
          ) : null}
        </div>
      )}
      {slot.hasPendingRequest && (
        <Badge
          className="mt-1 bg-yellow-100 text-yellow-800 border-yellow-200"
          variant="outline"
        >
          Pending Request
        </Badge>
      )}
      {remaining != null ? (
        <Badge
          className="mt-2 border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-300"
          variant="outline"
        >
          {t("endingSoon", { minutes: remaining })}
        </Badge>
      ) : null}
      {startsIn != null ? (
        <Badge
          className="mt-2 border-sky-300 bg-sky-50 text-sky-900 dark:border-sky-700 dark:bg-sky-950/40 dark:text-sky-300"
          variant="outline"
        >
          {t("startingSoon", { minutes: startsIn })}
        </Badge>
      ) : null}
      {slot.room ? (
        <Badge className="mt-2" variant="outline">
          {slot.room}
        </Badge>
      ) : null}
    </Link>
  );
}
