import { PageHeader } from "@/components/shared/page-header";
import {
  getPaginatedPendingClassActionRequests,
  getPaginatedProcessedClassActionRequests,
  approveRequestAction,
  rejectRequestAction,
} from "./actions";
import { ClassActionRequestList } from "@/components/shared/class-action-request-list";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { parsePageParam } from "@/lib/pagination";
import { TablePagination } from "@/components/shared/table-pagination";

export default async function AdminClassActionRequestsPage({
  searchParams,
}: {
  searchParams: Promise<{ page?: string; tab?: string }>;
}) {
  const params = await searchParams;
  const page = parsePageParam(params.page);
  const tab = params.tab || "pending";

  const [pendingRequests, processedRequests] = await Promise.all([
    getPaginatedPendingClassActionRequests({ page: tab === "pending" ? page : 1 }),
    getPaginatedProcessedClassActionRequests({ page: tab === "processed" ? page : 1 }),
  ]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="Class Action Requests"
        description="Review and approve teacher requests for class cancellations and replacements."
      />

      <Tabs defaultValue={tab} className="w-full">
        <TabsList>
          <TabsTrigger value="pending">
            Pending ({pendingRequests.totalCount})
          </TabsTrigger>
          <TabsTrigger value="processed">History</TabsTrigger>
        </TabsList>
        <TabsContent value="pending" className="mt-4">
          <ClassActionRequestList
            requests={pendingRequests.items as any}
            isAdmin={true}
            onApprove={approveRequestAction}
            onReject={rejectRequestAction}
          />
          <TablePagination
            pagination={pendingRequests}
            pathname="/school/class-action-requests"
            searchParams={{ tab: "pending" }}
          />
        </TabsContent>
        <TabsContent value="processed" className="mt-4">
          <ClassActionRequestList
            requests={processedRequests.items as any}
            isAdmin={false} // Don't show actions in history
            showReviewBy={true}
          />
          <TablePagination
            pagination={processedRequests}
            pathname="/school/class-action-requests"
            searchParams={{ tab: "processed" }}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
