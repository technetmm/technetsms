"use client";

import { Calendar, ExternalLink, Info } from "lucide-react";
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
import { formatTimetableTime, teacherNameFormatter } from "@/lib/formatter";
import { useLocale, useTranslations } from "next-intl";
import Link from "next/link";
import { useSession } from "next-auth/react";

export function TodaySchedule({
  timetableSlots,
  timeZone,
  sectionHrefPrefix = "/teacher/sections",
}: {
  timetableSlots: TimetableSlot[];
  timeZone: string;
  sectionHrefPrefix?: string;
}) {
  const nowContext = useTimetableNowContext(timeZone);
  const t = useTranslations("SchoolDashboard.todaySchedule");
  const locale = useLocale();
  const { data: session } = useSession();

  if (!session) return null;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          {t("title")}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {timetableSlots.length === 0 ? (
          <p className="text-muted-foreground">{t("empty")}</p>
        ) : (
          <div className="space-y-3">
            {timetableSlots.map((timetable) => {
              const slotState = nowContext
                ? getTimetableSlotState(timetable, nowContext)
                : "default";
              const isStudent = session.user.role === UserRole.STUDENT;
              const isTeacher = session.user.role === UserRole.TEACHER;
              const isSchoolAdmin =
                session.user.role === UserRole.SCHOOL_ADMIN ||
                session.user.role === UserRole.SCHOOL_SUPER_ADMIN;
              const staffNames = timetable.section.staffMappings.map((s) =>
                teacherNameFormatter(s.staff.name, s.staff.gender),
              );
              const studentNames = timetable.section.enrollments.map(
                (e) => e.student.name,
              );

              return (
                <div
                  key={timetable.id}
                  className={cn(
                    "flex flex-col gap-4 rounded-lg border p-4 hover:bg-muted sm:flex-row sm:items-center sm:justify-between",
                    getTimetableSlotBackgroundClass(slotState),
                  )}
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <div className="w-16 shrink-0 text-center sm:w-20 md:w-auto">
                      <div className="text-lg font-medium leading-tight">
                        {formatTimetableTime(timetable.startTime, locale)}
                      </div>
                    </div>
                    <div className="min-w-0">
                      <div className="flex min-w-0 flex-wrap items-center gap-2 font-medium">
                        <span className="min-w-0 wrap-break-word">
                          {timetable.section.name}
                        </span>
                        <Badge variant={"outline"} className="shrink-0">
                          {timetable.section.class.name}
                        </Badge>
                        {timetable.isReplacement && (
                          <Badge variant="default" className="shrink-0">
                            {t("replacement")}
                          </Badge>
                        )}
                      </div>
                      <div className="mt-1 text-sm text-muted-foreground">
                        {isStudent && (
                          <span className="wrap-break-word">
                            {staffNames.join(", ")}
                          </span>
                        )}
                        {isTeacher && (
                          <span className="wrap-break-word">
                            {studentNames.join(", ")}
                          </span>
                        )}
                        {isSchoolAdmin && (
                          <div className="space-y-1">
                            <div>
                              {staffNames.map((name) => (
                                <div key={name}>{name}</div>
                              ))}
                            </div>
                            <div className="wrap-break-word">
                              {studentNames.join(", ")}
                            </div>
                          </div>
                        )}
                      </div>
                      {timetable.room && (
                        <div className="text-sm text-muted-foreground">
                          {t("room", { room: timetable.room })}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-wrap items-center gap-2 pl-20 sm:justify-end sm:pl-0">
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
                    <Link
                      href={`${sectionHrefPrefix}/${timetable.section.id}`}
                      rel="noopener noreferrer"
                      aria-label={t("viewSectionDetails")}
                      title={t("viewSectionDetails")}
                      className="inline-flex size-8 items-center justify-center rounded-md border border-input hover:bg-accent hover:text-accent-foreground"
                    >
                      <Info className="size-4" />
                      <span className="sr-only">{t("viewSectionDetails")}</span>
                    </Link>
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
