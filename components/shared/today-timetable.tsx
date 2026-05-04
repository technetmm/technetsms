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
import { Gender } from "@/app/generated/prisma/enums";
import { useTimetableNowContext } from "@/hooks/use-timetable-now-context";
import { formatTimetableTime } from "@/lib/formatter";
import { useLocale } from "next-intl";
import Link from "next/link";
import { Button } from "../ui/button";

export function TodayTimetable({
  timetableSlots,
  timeZone,
}: {
  timetableSlots: TimetableSlot[];
  timeZone: string;
}) {
  const nowContext = useTimetableNowContext(timeZone);
  const locale = useLocale();

  return (
    <Card className="lg:col-span-2">
      <CardHeader className="flex flex-row justify-between items-center">
        <CardTitle className="flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          Today&apos;s Schedule
        </CardTitle>
        <Button variant={"ghost"} asChild>
          <Link href={"/teacher/timetable"}>View all timetables</Link>
        </Button>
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
                    <div>
                      <div className="font-medium">
                        {timetable.section.name}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {`${timetable.staff?.gender === Gender.MALE ? "Sir. " : "Tr."} ${timetable.staff?.name}`}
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
                      <Badge variant="default" color="blue">
                        Now
                      </Badge>
                    )}
                    {slotState === "upcoming" && (
                      <Badge variant="default" color="green">
                        Upcoming
                      </Badge>
                    )}
                    {slotState === "past" && (
                      <Badge variant="default" color="gray">
                        Finished
                      </Badge>
                    )}
                    <Badge variant="outline">
                      {formatTimetableTime(timetable.startTime, locale)}
                    </Badge>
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
