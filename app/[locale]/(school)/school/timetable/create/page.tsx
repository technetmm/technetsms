import { requireSchoolAdminAccess } from "@/lib/rbac";
import { PageHeader } from "@/components/shared/page-header";
import { TimetableForm } from "@/components/timetable/timetable-form";
import {
  createTimetableSlot,
  getAssignedStaffs,
} from "@/app/(school)/school/timetable/actions";
import { validateTime } from "@/lib/time";

export default async function CreateTimetablePage({
  searchParams,
}: {
  searchParams: Promise<{ dayOfWeek: string; startTime: string }>;
}) {
  await requireSchoolAdminAccess();

  const staff = await getAssignedStaffs();
  const { dayOfWeek, startTime } = await searchParams;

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
          dayOfWeek: (dayOfWeek as any) ?? "MON",
          startTime: startTime && validateTime(startTime) ? startTime : "09:00",
          id: "",
          staffId: "",
          sectionId: "",
          endTime:
            startTime && validateTime(startTime)
              ? `${Number(startTime.split(":")[0]) + 1}:${startTime.split(":")[1]}`
              : "10:00",
          room: null,
          remark: null,
        }}
      />
    </div>
  );
}
