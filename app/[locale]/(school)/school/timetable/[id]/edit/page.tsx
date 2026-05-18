import { notFound } from "next/navigation";
import { requireSchoolAdminAccess, requireTenant } from "@/lib/rbac";
import { PageHeader } from "@/components/shared/page-header";
import { TimetableForm } from "@/components/timetable/timetable-form";
import { getAssignedStaffs, getTimetableById, updateTimetableSlot } from "@/app/(school)/school/timetable/actions";

export default async function EditTimetablePage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ returnTo?: string }>;
}) {
  await requireSchoolAdminAccess();
  const schoolId = await requireTenant();
  const { id } = await params;
  const query = await searchParams;
  const returnTo =
    query.returnTo && query.returnTo.startsWith("/school/")
      ? query.returnTo
      : "/school/timetable";

  const [slot, staff] = await Promise.all([
    getTimetableById(id),
    getAssignedStaffs(),
  ]);

  if (!slot) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Edit Timetable Slot"
        description="Update a weekly schedule block."
      />
      <TimetableForm
        mode="edit"
        action={updateTimetableSlot}
        staff={staff}
        initialData={slot}
        redirectPath={returnTo}
        cancelPath={returnTo}
      />
    </div>
  );
}
