import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { ReplacementClassForm } from "@/components/shared/replacement-class-form";
import {
  requireTeacherAccess,
  updateReplacementClassAsTeacher,
} from "@/app/(teacher)/teacher/actions";
import { prisma } from "@/lib/prisma";

export default async function EditTeacherReplacementClassPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const scope = await requireTeacherAccess();
  if (!scope.schoolId || !scope.staffId) {
    return null;
  }

  const { id } = await params;

  const [replacement, slots] = await Promise.all([
    prisma.replacementClass.findFirst({
      where: {
        id,
        schoolId: scope.schoolId,
        staffId: scope.staffId,
      },
      select: {
        id: true,
        timetableId: true,
        originalDate: true,
        replacementDate: true,
        startTime: true,
        endTime: true,
        room: true,
        remark: true,
      },
    }),
    prisma.timetable.findMany({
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
    }),
  ]);

  if (!replacement) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Edit Replacement Class"
        description="Update your replacement class details."
      />
      <ReplacementClassForm
        mode="edit"
        cancelPath="/teacher/replacement-classes"
        timetableOptions={slots.map((slot) => ({
          id: slot.id,
          label: `${slot.dayOfWeek} ${slot.startTime}-${slot.endTime} | ${slot.section.name} (${slot.section.class.name}) | ${slot.staff.name}`,
          defaultStartTime: slot.startTime,
          defaultEndTime: slot.endTime,
        }))}
        initialData={{
          id: replacement.id,
          timetableId: replacement.timetableId,
          originalDate: replacement.originalDate.toISOString().slice(0, 10),
          replacementDate: replacement.replacementDate
            .toISOString()
            .slice(0, 10),
          startTime: replacement.startTime,
          endTime: replacement.endTime,
          room: replacement.room ?? undefined,
          remark: replacement.remark ?? undefined,
        }}
        onSubmit={updateReplacementClassAsTeacher}
      />
    </div>
  );
}
