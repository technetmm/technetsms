"use client";

import { Calendar, ExternalLink } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "../ui/badge";
import {
  getTimetableSlotBackgroundClass,
  getTimetableSlotState,
} from "@/lib/timetable-highlight";
import { cn } from "@/lib/utils";
import { TimetableSlot } from "./TimetableGrid";
import { useTimetableNowContext } from "@/hooks/use-timetable-now-context";
import { formatTimetableTime } from "@/lib/formatter";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { Button } from "../ui/button";
import { useSession } from "next-auth/react";

export function TodayTimetable({
  timetableSlots,
  timeZone,
}: {
  timetableSlots: TimetableSlot[];
  timeZone: string;
}) {
  const t = useTranslations("SchoolDashboard.todaySchedule");
  const nowContext = useTimetableNowContext(timeZone);
  const locale = useLocale();
  const { data: session } = useSession();

  if (!session) {
    return null;
  }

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
                <div
                  key={timetable.id}
                  className={cn(
                    "flex items-center justify-between p-4 rounded-lg border cursor-pointer hover:bg-muted",
                    getTimetableSlotBackgroundClass(slotState),
                  )}
                >
                  <div className="flex items-center gap-4">
                    <div>
                      <div className="font-medium">
                        {timetable.section.name}
                        {timetable.isReplacement && (
                          <Badge variant="default" className="ml-2">
                            {t("replacement")}
                          </Badge>
                        )}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {timetable.section.enrollments
                          .map((e) => e.student.name)
                          .join(", ")}
                      </div>
                      {timetable.room && (
                        <div className="text-sm text-muted-foreground">
                          Room {timetable.room}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {timetable.section.meetingLink && (
                      <Link
                        href={timetable.section.meetingLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        aria-label={t("openLink")}
                        title={t("openLink")}
                        className="inline-flex size-8 items-center justify-center rounded-md border border-input hover:bg-accent hover:text-accent-foreground"
                      >
                        <ExternalLink className="size-4" />
                        <span className="sr-only">{t("openLink")}</span>
                      </Link>
                    )}
                    {slotState === "active" && (
                      <Badge
                        variant="default"
                        className="bg-emerald-600 text-white dark:bg-emerald-800 dark:text-white"
                      >
                        {t("now")}
                      </Badge>
                    )}
                    {slotState === "upcoming" && (
                      <Badge
                        variant="default"
                        className="bg-sky-600 text-white dark:bg-sky-800 dark:text-white"
                      >
                        {t("upcoming")}
                      </Badge>
                    )}
                    {slotState === "past" && (
                      <Badge variant="default">{t("finished")}</Badge>
                    )}
                    <Badge variant="outline">
                      {formatTimetableTime(timetable.startTime, locale)}
                    </Badge>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
