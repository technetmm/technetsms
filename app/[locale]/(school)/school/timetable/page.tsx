import Link from "next/link";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { TimetableTable } from "@/components/timetable/timetable-table";
import {
  DragDropWeekTimetable,
  Slot,
} from "@/components/timetable/drag-drop-week";
import { requireSchoolAdminAccess } from "@/lib/rbac";
import {
  getReplacementClasses,
  getTimetable,
} from "@/app/(school)/school/timetable/actions";
import { parsePageParam } from "@/lib/pagination";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { parseTableFilterEnumParam, parseTextParam } from "@/lib/table-filters";
import { DayOfWeek } from "@/app/generated/prisma/enums";
import { TimetableFilters } from "@/components/timetable/timetable-filters";
import { getTranslations } from "next-intl/server";
import { prisma } from "@/lib/prisma";
import { normalizeTimeZone, resolveEffectiveTimeZone } from "@/lib/time-zone";
import { APP_TIME_ZONE, getAppStartOfDayUtc } from "@/lib/app-time";
import { JS_DAY_TO_TIMETABLE_DAY } from "@/lib/timetable-highlight";

export default async function TimetablePage({
  searchParams,
}: {
  searchParams: Promise<{
    page?: string;
    q?: string;
    dayOfWeek?: string;
    timeZone?: string;
  }>;
}) {
  const sessionUser = await requireSchoolAdminAccess();
  const params = await searchParams;
  const { page: pageParam } = params;
  const page = parsePageParam(pageParam);
  const q = parseTextParam(params.q);
  const dayOfWeek = parseTableFilterEnumParam(params.dayOfWeek, [
    DayOfWeek.MON,
    DayOfWeek.TUE,
    DayOfWeek.WED,
    DayOfWeek.THU,
    DayOfWeek.FRI,
    DayOfWeek.SAT,
    DayOfWeek.SUN,
  ] as const);
  const today = getAppStartOfDayUtc();
  const [slots, replacementClasses, viewer] = await Promise.all([
    getTimetable(),
    getReplacementClasses({ replacementDateFrom: today }),
    prisma.user.findUnique({
      where: { id: sessionUser.id },
      select: { timeZone: true },
    }),
  ]);
  const viewerTimeZone = resolveEffectiveTimeZone(viewer?.timeZone);
  const selectedTimeZone = normalizeTimeZone(params.timeZone) ?? viewerTimeZone;
  const mappedSlots = slots.map(({ cancellations, ...slot }) => ({
    ...slot,
    isCancelled: cancellations.length > 0,
  }));
  const mappedReplacementSlots = replacementClasses.map((replacement) => ({
    id: `replacement-${replacement.id}`,
    dayOfWeek:
      JS_DAY_TO_TIMETABLE_DAY[replacement.replacementDate.getUTCDay()] ?? "MON",
    startTime: replacement.startTime,
    endTime: replacement.endTime,
    staff: replacement.staff,
    section: replacement.section,
    isCancelled: false,
    isReplacement: true,
    replacementClassId: replacement.id,
    timetableId: replacement.timetableId,
    originalDate: replacement.originalDate.toISOString().slice(0, 10),
    replacementDate: replacement.replacementDate.toISOString().slice(0, 10),
    room: replacement.room,
    remark: replacement.remark,
  }));
  const allSlots = [...mappedSlots, ...mappedReplacementSlots];
  const t = await getTranslations("SchoolEntities.timetable.list");

  return (
    <div className="space-y-6">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <Button asChild>
            <Link href="/school/timetable/create">{t("new")}</Link>
          </Button>
        }
      />
      <DragDropWeekTimetable
        slots={allSlots as unknown as Slot[]}
        timeZone={selectedTimeZone}
        sourceTimeZone={APP_TIME_ZONE}
      />
      <Card>
        <CardHeader>
          <CardTitle>{t("filters")}</CardTitle>
        </CardHeader>
        <CardContent>
          <TimetableFilters
            q={q}
            dayOfWeek={dayOfWeek}
            timeZone={selectedTimeZone}
          />
        </CardContent>
      </Card>
      <TimetableTable
        page={page}
        filters={{ q, dayOfWeek }}
        timeZone={selectedTimeZone}
        searchParams={{
          q: params.q,
          dayOfWeek: params.dayOfWeek,
          page: params.page,
          timeZone: params.timeZone,
        }}
      />
    </div>
  );
}
