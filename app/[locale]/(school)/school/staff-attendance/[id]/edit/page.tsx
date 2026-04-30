import Link from "next/link";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { Button } from "@/components/ui/button";
import { AttendanceEditForm } from "@/components/attendance/attendance-edit-form";
import {
  getStaffAttendanceEditData,
  updateStaffAttendance,
} from "@/app/(school)/school/staff-attendance/actions";
import { requireSchoolAdmin } from "@/lib/permissions";

export default async function EditStaffAttendancePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireSchoolAdmin();
  const { id } = await params;
  if (!id) notFound();

  const attendance = await getStaffAttendanceEditData(id);
  if (!attendance) notFound();

  return (
    <div className="space-y-6">
      <PageHeader
        title="Edit staff attendance"
        description="Update status or remark for this staff attendance record."
        actions={
          <Button asChild variant="outline">
            <Link href="/school/staff-attendance">Back</Link>
          </Button>
        }
      />

      <AttendanceEditForm
        title="Staff attendance"
        backHref="/school/staff-attendance"
        action={updateStaffAttendance}
        attendance={{
          id: attendance.id,
          date: attendance.date,
          status: attendance.status,
          remark: attendance.remark,
          personLabel: attendance.staff.name,
          sectionLabel: `${attendance.section.class.name} • ${attendance.section.name}`,
        }}
      />
    </div>
  );
}

