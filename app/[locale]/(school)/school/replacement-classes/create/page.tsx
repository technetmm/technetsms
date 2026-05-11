import { PageHeader } from "@/components/shared/page-header";
import { ReplacementClassForm } from "@/components/shared/replacement-class-form";
import {
  createReplacementClassAsAdmin,
} from "@/app/(school)/school/timetable/actions";
import { prisma } from "@/lib/prisma/client";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";

export default async function CreateSchoolReplacementClassPage() {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();

  const slots = await prisma.timetable.findMany({
    where: { schoolId },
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
        description="Schedule a temporary class for an existing timetable slot."
      />
      <ReplacementClassForm
        mode="create"
        cancelPath="/school/replacement-classes"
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
        onSubmit={createReplacementClassAsAdmin}
      />
    </div>
  );
}
