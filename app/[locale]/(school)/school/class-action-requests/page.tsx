import { PageHeader } from "@/components/shared/page-header";
import {
  getPendingClassActionRequests,
  getProcessedClassActionRequests,
  approveRequestAction,
  rejectRequestAction,
} from "./actions";
import { ClassActionRequestList } from "@/components/shared/class-action-request-list";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

export default async function AdminClassActionRequestsPage() {
  const [pendingRequests, processedRequests] = await Promise.all([
    getPendingClassActionRequests(),
    getProcessedClassActionRequests(),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Class Action Requests"
        description="Review and approve teacher requests for class cancellations and replacements."
      />

      <Tabs defaultValue="pending" className="w-full">
        <TabsList>
          <TabsTrigger value="pending">
            Pending ({pendingRequests.length})
          </TabsTrigger>
          <TabsTrigger value="processed">History</TabsTrigger>
        </TabsList>
        <TabsContent value="pending" className="mt-4">
          <ClassActionRequestList
            requests={pendingRequests as any}
            isAdmin={true}
            onApprove={approveRequestAction}
            onReject={rejectRequestAction}
          />
        </TabsContent>
        <TabsContent value="processed" className="mt-4">
          <ClassActionRequestList
            requests={processedRequests as any}
            isAdmin={false} // Don't show actions in history
            showReviewBy={true}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
