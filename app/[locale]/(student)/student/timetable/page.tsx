import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Calendar, Clock, Download, Users } from "lucide-react";
import { getStudentTimetable } from "@/app/[locale]/(student)/student/actions";
import { formatTime, isCurrentTimeInRange } from "@/lib/timezone";
import { getTranslations } from "next-intl/server";
import { TimetableGrid } from "@/components/shared/TimetableGrid";
import { cn } from "@/lib/utils";
import { getTimetableSlotBackgroundClass } from "@/lib/timetable-highlight";

const DAYS_OF_WEEK = [
  { key: "MON", label: "Monday" },
  { key: "TUE", label: "Tuesday" },
  { key: "WED", label: "Wednesday" },
  { key: "THU", label: "Thursday" },
  { key: "FRI", label: "Friday" },
  { key: "SAT", label: "Saturday" },
];

export default async function StudentTimetablePage() {
  const t = await getTranslations("StudentTimetable");
  const timetableData = await getStudentTimetable();

  if (!timetableData) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Student Timetable</CardTitle>
        </CardHeader>
        <CardContent>
          Your student profile is not linked yet. Please contact your school
          admin.
        </CardContent>
      </Card>
    );
  }

  const { timetables, timeZone } = timetableData;

  const today = new Date().getDay();
  const todayIndex = today === 0 ? 6 : today - 1; // Convert Sunday=0 to Saturday=6

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm">
            <Download className="h-4 w-4 mr-2" />
            Download PDF
          </Button>
        </div>
      </div>

      {/* Weekly Grid View */}
      <TimetableGrid timeZone={timeZone} slots={timetables} />

      {/* Today's Schedule Detail */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Calendar className="h-5 w-5" />
            Today&apos;s Schedule
          </CardTitle>
        </CardHeader>
        <CardContent>
          {timetables.filter(
            (t) => t.dayOfWeek === DAYS_OF_WEEK[todayIndex]?.key,
          ).length === 0 ? (
            <p className="text-muted-foreground">
              No classes scheduled for today
            </p>
          ) : (
            <div className="space-y-3">
              {timetables
                .filter((t) => t.dayOfWeek === DAYS_OF_WEEK[todayIndex]?.key)
                .sort((a, b) => a.startTime.localeCompare(b.startTime))
                .map((timetable) => {
                  const isCurrent = isCurrentTimeInRange(
                    timetable.startTime,
                    timetable.endTime,
                    timeZone,
                  );

                  return (
                    <div
                      key={timetable.id}
                      className={cn(
                        "flex items-center justify-between p-4 rounded-lg border",
                        isCurrent && getTimetableSlotBackgroundClass("active"),
                      )}
                    >
                      <div className="flex items-center gap-4">
                        <div className="text-center">
                          <div className="text-lg font-medium">
                            {formatTime(
                              new Date(`2024-01-01T${timetable.startTime}`),
                              timeZone,
                            )}
                          </div>
                        </div>
                        <div>
                          <div className="font-medium">
                            {timetable.section.class.name}
                          </div>
                          <div className="text-sm text-muted-foreground">
                            {timetable.staff.name}
                          </div>
                          {timetable.room && (
                            <div className="text-sm text-muted-foreground">
                              Room {timetable.room}
                            </div>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {isCurrent && <Badge variant="default">Now</Badge>}
                        <Badge variant="outline">
                          {timetable.section.name}
                        </Badge>
                      </div>
                    </div>
                  );
                })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Weekly Summary */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Classes</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{timetables.length}</div>
            <p className="text-xs text-muted-foreground">This week</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Active Courses
            </CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {new Set(timetables.map((t) => t.section.class.name)).size}
            </div>
            <p className="text-xs text-muted-foreground">Different subjects</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Today&apos;s Classes
            </CardTitle>
            <Clock className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {
                timetables.filter(
                  (t) => t.dayOfWeek === DAYS_OF_WEEK[todayIndex]?.key,
                ).length
              }
            </div>
            <p className="text-xs text-muted-foreground">Scheduled today</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
