import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Calendar, Clock, Users } from "lucide-react";
import {
  exportStudentTimetableToExcel,
  exportStudentTimetableToPdf,
  getStudentTimetable,
} from "@/app/[locale]/(student)/student/actions";
import { getTranslations } from "next-intl/server";
import { TimetableGrid } from "@/components/shared/TimetableGrid";
import { TodaySchedule } from "@/components/shared/today-schedule";
import {
  createTimetableNowContext,
} from "@/lib/timetable-highlight";
import { TimetableExportMenu } from "@/components/shared/timetable-export-menu";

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

  const todayContext = createTimetableNowContext(new Date(), timeZone);
  const todayInStudentTimeZone = new Date(
    new Date().toLocaleString("en-US", { timeZone }),
  );
  const todayDateKey = todayInStudentTimeZone.toISOString().slice(0, 10);
  const todayScheduleSlots = timetables
    .filter(
      (t) =>
        t.dayOfWeek === todayContext.dayOfWeek &&
        !t.isCancelled &&
        (!("isReplacement" in t && t.isReplacement) ||
          t.replacementDate === todayDateKey),
    )
    .sort((a, b) => a.startTime.localeCompare(b.startTime));

  return (
    <div id="student-timetable" className="min-w-0 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <div className="flex items-center gap-2">
          <TimetableExportMenu
            exportExcel={exportStudentTimetableToExcel}
            exportPdf={exportStudentTimetableToPdf}
          />
        </div>
      </div>

      {/* Weekly Grid View */}
      <TimetableGrid timeZone={timeZone} slots={timetables} />

      {/* Today's Schedule Detail */}
      <TodaySchedule
        timetableSlots={todayScheduleSlots}
        timeZone={timeZone}
      />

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
              {todayScheduleSlots.length}
            </div>
            <p className="text-xs text-muted-foreground">Scheduled today</p>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
