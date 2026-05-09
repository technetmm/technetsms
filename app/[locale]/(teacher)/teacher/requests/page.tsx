import { PageHeader } from "@/components/shared/page-header";
import { getTeacherClassActionRequests } from "./actions";
import { ClassActionRequestList } from "@/components/shared/class-action-request-list";

export default async function TeacherRequestsPage() {
  const requests = await getTeacherClassActionRequests();
  return (
    <div className="space-y-6">
      <PageHeader
        title="My Requests"
        description="Track the status of your class cancellation and replacement requests."
      />

      <ClassActionRequestList
        requests={requests as any}
        isAdmin={false}
        showRequestBy={false}
      />
    </div>
  );
}
