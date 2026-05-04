"use client";

import { Calendar } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "../ui/badge";
import {
  getTimetableSlotBackgroundClass,
  getTimetableSlotState,
} from "@/lib/timetable-highlight";
import { cn } from "@/lib/utils";
import { TimetableSlot } from "./TimetableGrid";
import { UserRole } from "@/app/generated/prisma/enums";
import { useTimetableNowContext } from "@/hooks/use-timetable-now-context";
import { formatTimetableTime } from "@/lib/formatter";
import { useLocale } from "next-intl";
import Link from "next/link";
import { useSession } from "next-auth/react";

export function TodaySchedule({
  timetableSlots,
  timeZone,
}: {
  timetableSlots: TimetableSlot[];
  timeZone: string;
}) {
  const nowContext = useTimetableNowContext(timeZone);
  const locale = useLocale();
  const { data: session } = useSession();

  if (!session) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          Today&apos;s Schedule
        </CardTitle>
      </CardHeader>
      <CardContent>
        {timetableSlots.length === 0 ? (
          <p className="text-muted-foreground">
            No classes scheduled for today
          </p>
        ) : (
          <div className="space-y-3">
            {timetableSlots.map((timetable) => {
              const slotState = nowContext
                ? getTimetableSlotState(timetable, nowContext)
                : "default";

              return (
                <Link
                  key={timetable.id}
                  href={`/teacher/sections/${timetable.section.id}`}
                  className={cn(
                    "flex items-center justify-between p-4 rounded-lg border cursor-pointer hover:bg-muted",
                    getTimetableSlotBackgroundClass(slotState),
                  )}
                >
                  <div className="flex items-center gap-4">
                    <div className="text-center">
                      <div className="text-lg font-medium">
                        {formatTimetableTime(timetable.startTime, locale)}
                      </div>
                    </div>
                    <div>
                      <div className="font-medium">
                        {timetable.section.name}
                        <Badge variant={"outline"} className="ml-2">
                          {timetable.section.class.name}
                        </Badge>
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {session?.user.role === UserRole.STUDENT
                          ? `${timetable.section.staffMappings.map((s) => (s.staff.gender === "MALE" ? "Sir. " + s.staff.name : "Tr. " + s.staff.name)).join(", ")}`
                          : `${timetable.section.enrollments.map((e) => e.student.name).join(", ")}`}
                      </div>
                      {timetable.room && (
                        <div className="text-sm text-muted-foreground">
                          Room {timetable.room}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {slotState === "active" && (
                      <Badge
                        variant="default"
                        className="bg-emerald-600 text-white dark:bg-emerald-800 dark:text-white"
                      >
                        Now
                      </Badge>
                    )}
                    {slotState === "upcoming" && (
                      <Badge
                        variant="default"
                        className="bg-sky-600 text-white dark:bg-sky-800 dark:text-white"
                      >
                        Upcoming
                      </Badge>
                    )}
                    {slotState === "past" && (
                      <Badge variant="default">Finished</Badge>
                    )}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
