import { requireSchoolAdminAccess } from "@/lib/rbac";
import { PageHeader } from "@/components/shared/page-header";
import { TimetableForm } from "@/components/timetable/timetable-form";
import {
  createTimetableSlot,
  getAssignedStaffs,
} from "@/app/(school)/school/timetable/actions";
import { validateTime } from "@/lib/time";
import { DayOfWeek } from "@/app/generated/prisma/enums";

const DAY_VALUES = new Set<string>(Object.values(DayOfWeek));

function resolveDayOfWeek(value: string | undefined) {
  return value && DAY_VALUES.has(value) ? (value as DayOfWeek) : DayOfWeek.MON;
}

function resolveTime(value: string | undefined, fallback: string) {
  return value && validateTime(value) ? value : fallback;
}

function addOneHour(value: string) {
  const [rawHour, minute] = value.split(":");
  const hour = (Number(rawHour) + 1) % 24;
  return `${String(hour).padStart(2, "0")}:${minute}`;
}

export default async function CreateTimetablePage({
  searchParams,
}: {
  searchParams: Promise<{ dayOfWeek?: string; startTime?: string }>;
}) {
  await requireSchoolAdminAccess();

  const staff = await getAssignedStaffs();
  const { dayOfWeek, startTime } = await searchParams;
  const resolvedStartTime = resolveTime(startTime, "09:00");

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Timetable Slot"
        description="Add a weekly schedule block."
      />
      <TimetableForm
        mode="create"
        action={createTimetableSlot}
        staff={staff}
        initialData={{
          dayOfWeek: resolveDayOfWeek(dayOfWeek),
          startTime: resolvedStartTime,
          id: "",
          staffId: "",
          sectionId: "",
          endTime: addOneHour(resolvedStartTime),
          room: null,
          remark: null,
        }}
      />
    </div>
  );
}
