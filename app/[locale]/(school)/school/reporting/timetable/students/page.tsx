import { getTranslations } from "next-intl/server";
import { PageHeader } from "@/components/shared/page-header";
import {
  TimetableGrid,
  TimetableSlot,
} from "@/components/shared/TimetableGrid";
import { TimetableExportMenu } from "@/components/shared/timetable-export-menu";
import { StudentFilter } from "@/components/reporting/student-filter";
import { SectionFilter } from "@/components/reporting/section-filter";
import { prisma } from "@/lib/prisma";
import { requireSchoolAdminAccess } from "@/lib/rbac";
import { APP_TIME_ZONE, getAppStartOfDayUtc } from "@/lib/app-time";
import { normalizeTimeZone, resolveEffectiveTimeZone } from "@/lib/time-zone";
import { activeTimetableWhereForDate } from "@/lib/timetable-effective";
import { JS_DAY_TO_TIMETABLE_DAY } from "@/lib/timetable-highlight";
import {
  exportStudentTimetableToExcel,
  exportStudentTimetableToPdf,
} from "./actions";

export default async function StudentTimetableReportPage({
  searchParams,
}: {
  searchParams: Promise<{
    studentId?: string;
    timeZone?: string;
    sectionId?: string;
  }>;
}) {
  const user = await requireSchoolAdminAccess();
  const t = await getTranslations("ReportingPage");
  const params = await searchParams;
  const schoolId = user.schoolId!;
  const today = getAppStartOfDayUtc();

  const [studentList, viewer] = await Promise.all([
    prisma.student.findMany({
      where: {
        schoolId,
        enrollments: { some: { status: "ACTIVE" } },
      },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    }),
    prisma.user.findUnique({
      where: { id: user.id },
      select: { timeZone: true },
    }),
  ]);

  const studentId =
    params.studentId &&
    studentList.some((student) => student.id === params.studentId)
      ? params.studentId
      : studentList[0]?.id;

  const sections = studentId
    ? await prisma.section.findMany({
        where: {
          schoolId,
          enrollments: {
            some: {
              studentId,
              status: "ACTIVE",
            },
          },
        },
        orderBy: { name: "asc" },
        select: {
          id: true,
          name: true,
          class: { select: { name: true } },
        },
      })
    : [];

  const formattedSections = sections.map((s) => ({
    id: s.id,
    name: s.name,
    className: s.class.name,
  }));

  const viewerTimeZone = resolveEffectiveTimeZone(viewer?.timeZone);
  const selectedTimeZone = normalizeTimeZone(params.timeZone) ?? viewerTimeZone;

  let slots: TimetableSlot[] = [];

  if (studentId) {
    const [timetableSlots, replacementClasses] = await Promise.all([
      prisma.timetable.findMany({
        where: {
          schoolId,
          ...activeTimetableWhereForDate(today),
          ...(params.sectionId ? { sectionId: params.sectionId } : {}),
          section: {
            enrollments: {
              some: {
                studentId,
                status: "ACTIVE",
              },
            },
          },
        },
        orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
        select: {
          id: true,
          dayOfWeek: true,
          startTime: true,
          endTime: true,
          room: true,
          staff: { select: { name: true, gender: true } },
          section: {
            select: {
              id: true,
              name: true,
              meetingLink: true,
              class: { select: { name: true } },
              enrollments: {
                where: { status: "ACTIVE" },
                select: {
                  student: { select: { id: true, name: true, gender: true } },
                },
              },
              staffMappings: {
                select: {
                  staff: { select: { name: true, gender: true } },
                },
              },
            },
          },
          cancellations: {
            where: {
              cancelDate: {
                gte: today,
              },
            },
            select: { id: true },
          },
        },
      }),
      prisma.replacementClass.findMany({
        where: {
          schoolId,
          replacementDate: { gte: today },
          ...(params.sectionId ? { sectionId: params.sectionId } : {}),
          section: {
            enrollments: {
              some: {
                studentId,
                status: "ACTIVE",
              },
            },
          },
        },
        orderBy: [{ replacementDate: "asc" }, { startTime: "asc" }],
        select: {
          id: true,
          timetableId: true,
          originalDate: true,
          replacementDate: true,
          startTime: true,
          endTime: true,
          room: true,
          remark: true,
          staff: { select: { name: true, gender: true } },
          section: {
            select: {
              id: true,
              name: true,
              meetingLink: true,
              class: { select: { name: true } },
              enrollments: {
                where: { status: "ACTIVE" },
                select: {
                  student: { select: { id: true, name: true, gender: true } },
                },
              },
              staffMappings: {
                select: {
                  staff: { select: { name: true, gender: true } },
                },
              },
            },
          },
        },
      }),
    ]);

    const regularSlots = timetableSlots.map(({ cancellations, ...slot }) => ({
      ...slot,
      isCancelled: cancellations.length > 0,
    }));
    const replacementSlots = replacementClasses.map((replacement) => ({
      id: `replacement-${replacement.id}`,
      dayOfWeek:
        JS_DAY_TO_TIMETABLE_DAY[replacement.replacementDate.getUTCDay()] ??
        "MON",
      startTime: replacement.startTime,
      endTime: replacement.endTime,
      room: replacement.room,
      staff: replacement.staff,
      section: replacement.section,
      isCancelled: false,
      isReplacement: true,
      replacementClassId: replacement.id,
      timetableId: replacement.timetableId,
      originalDate: replacement.originalDate.toISOString().slice(0, 10),
      replacementDate: replacement.replacementDate.toISOString().slice(0, 10),
      remark: replacement.remark,
    }));

    slots = [...regularSlots, ...replacementSlots] as TimetableSlot[];
  }

  return (
    <div className="flex-1 space-y-4 p-4 pt-6 md:p-8">
      <PageHeader
        title={t("reports.studentTimetable.title")}
        description={t("reports.studentTimetable.description")}
        actions={
          studentId ? (
            <TimetableExportMenu
              exportExcel={exportStudentTimetableToExcel.bind(null, studentId)}
              exportPdf={exportStudentTimetableToPdf.bind(null, studentId)}
              timeZone={selectedTimeZone}
            />
          ) : null
        }
      />

      <div className="flex items-center gap-4">
        <StudentFilter studentList={studentList} defaultStudentId={studentId} />
        <SectionFilter
          sections={formattedSections}
          defaultSectionId={params.sectionId}
        />
      </div>

      <TimetableGrid
        slots={slots}
        timeZone={selectedTimeZone ?? APP_TIME_ZONE}
        viewFullTimetableHref={null}
        viewBy={"student"}
      />
    </div>
  );
}
