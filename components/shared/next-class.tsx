"use client";

import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Clock } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { TimetableSlot } from "./TimetableGrid";
import { useTimetableNowContext } from "@/hooks/use-timetable-now-context";
import {
  getTimetableSlotState,
  TimetableNowContext,
} from "@/lib/timetable-highlight";
import { useMemo } from "react";
import { APP_TIME_ZONE } from "@/lib/app-time";

export default function NextClass({
  timetableSlots,
  timeZone,
}: {
  timetableSlots: TimetableSlot[];
  timeZone: string;
}) {
  const nowContext = useTimetableNowContext(
    timeZone || APP_TIME_ZONE,
  ) as TimetableNowContext;
  const timetables = useMemo(() => {
    if (!timetableSlots || !nowContext) return [];

    return timetableSlots.filter(
      (timetable) =>
        getTimetableSlotState(timetable, nowContext) === "upcoming",
    );
  }, [timetableSlots, nowContext]);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Clock className="h-5 w-5" />
          Next Class
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {timetables && timetables.length === 0 ? (
          <p className="text-muted-foreground">
            No classes scheduled for today
          </p>
        ) : (
          timetables.map((timetable) => (
            <Link
              key={timetable.id}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={"Open Link"}
              href={
                timetable.section.meetingLink ||
                `/teacher/sections/${timetable.section.id}`
              }
              className={
                "flex flex-col rounded-lg border p-3 cursor-pointer hover:bg-muted"
              }
              title="Click to join the meeting when the class has meeting link. If not available, click to view the class details."
            >
              <div className="font-bold">{timetable.section.name}</div>
              <div className="text-sm text-muted-foreground">
                {timetable.section.class.name}
              </div>
              <div className="text-sm text-muted-foreground">
                {timetable.room || "No room assigned"}
              </div>
            </Link>
          ))
        )}
      </CardContent>
    </Card>
  );
}
