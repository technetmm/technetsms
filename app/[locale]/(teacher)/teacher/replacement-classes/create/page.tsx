import { PageHeader } from "@/components/shared/page-header";
import { ReplacementClassForm } from "@/components/shared/replacement-class-form";
import { createReplacementClassAsTeacher, requireTeacherAccess } from "@/app/(teacher)/teacher/actions";
import { prisma } from "@/lib/prisma/client";

export default async function CreateTeacherReplacementClassPage() {
  const scope = await requireTeacherAccess();

  if (!scope.schoolId || !scope.staffId) {
    return null;
  }

  const slots = await prisma.timetable.findMany({
    where: { schoolId: scope.schoolId, staffId: scope.staffId },
    orderBy: [{ dayOfWeek: "asc" }, { startTime: "asc" }],
    select: {
      id: true,
      dayOfWeek: true,
      startTime: true,
      endTime: true,
      section: { select: { name: true, class: { select: { name: true } } } },
      staff: { select: { name: true } },
    },
  });

  const today = new Date().toISOString().slice(0, 10);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Create Replacement Class"
        description="Schedule a temporary class for one of your timetable slots."
      />
      <ReplacementClassForm
        mode="create"
        cancelPath="/teacher/replacement-classes"
        timetableOptions={slots.map((slot) => ({
          id: slot.id,
          label: `${slot.dayOfWeek} ${slot.startTime}-${slot.endTime} | ${slot.section.name} (${slot.section.class.name}) | ${slot.staff.name}`,
          defaultStartTime: slot.startTime,
          defaultEndTime: slot.endTime,
        }))}
        initialData={{
          timetableId: "",
          originalDate: today,
          replacementDate: today,
          startTime: "09:00",
          endTime: "10:00",
          room: "",
          remark: "",
        }}
        onSubmit={createReplacementClassAsTeacher}
      />
    </div>
  );
}
