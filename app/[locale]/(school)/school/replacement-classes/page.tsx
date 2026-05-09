import { PageHeader } from "@/components/shared/page-header";
import { ReplacementClassTable } from "@/components/shared/replacement-class-table";
import {
  deleteReplacementClassAsAdmin,
  getReplacementClasses,
} from "@/app/(school)/school/timetable/actions";

export default async function SchoolReplacementClassesPage() {
  const rows = await getReplacementClasses();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Replacement Classes"
        description="Create and manage temporary replacement classes."
      />
      <ReplacementClassTable
        rows={rows.map((row) => ({
          id: row.id,
          timetableId: row.timetableId,
          sectionName: row.section.name,
          className: row.section.class.name,
          staffName: row.staff.name,
          originalDate: row.originalDate.toISOString().slice(0, 10),
          replacementDate: row.replacementDate.toISOString().slice(0, 10),
          startTime: row.startTime,
          endTime: row.endTime,
          room: row.room,
        }))}
        createHref="/school/replacement-classes/create"
        editBaseHref="/school/replacement-classes"
        onDelete={deleteReplacementClassAsAdmin}
      />
    </div>
  );
}
