import { PageHeader } from "@/components/shared/page-header";
import { ReplacementClassTable } from "@/components/shared/replacement-class-table";
import {
  deleteReplacementClassAsTeacher,
  getTeacherReplacementClasses,
} from "@/app/(teacher)/teacher/actions";

export default async function TeacherReplacementClassesPage() {
  const rows = await getTeacherReplacementClasses();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Replacement Classes"
        description="Create and manage your temporary replacement classes."
      />
      <ReplacementClassTable
        rows={rows.map((row) => ({
          id: row.id,
          timetableId: row.timetableId,
          sectionName: row.section.name,
          className: row.section.class.name,
          staffName:
            row.section.staffMappings[0]?.staff.name ?? "Assigned teacher",
          originalDate: row.originalDate.toISOString().slice(0, 10),
          replacementDate: row.replacementDate.toISOString().slice(0, 10),
          startTime: row.startTime,
          endTime: row.endTime,
          room: row.room,
        }))}
        createHref="/teacher/replacement-classes/create"
        editBaseHref="/teacher/replacement-classes"
        onDelete={deleteReplacementClassAsTeacher}
      />
    </div>
  );
}
