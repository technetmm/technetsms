"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import {
  ClassActionStatus,
  ClassActionType,
} from "@/app/generated/prisma/enums";
import { Textarea } from "../ui/textarea";
import { formatTimetableTimeRange, formatUserDateTime } from "@/lib/formatter";
import { useLocale } from "next-intl";
import { useSession } from "next-auth/react";

type Request = {
  id: string;
  type: ClassActionType;
  status: ClassActionStatus;
  reason: string | null;
  cancelDate: Date | null;
  originalDate: Date | null;
  replacementDate: Date | null;
  startTime: string | null;
  endTime: string | null;
  room: string | null;
  createdAt: Date;
  requestedBy: { name: string | null; image: string | null };
  reviewedBy?: { name: string | null } | null;
  reviewRemark?: string | null;
  timetable: {
    section: { name: string; class: { name: string } };
    staff: { name: string };
  };
};

export function ClassActionRequestList({
  requests,
  isAdmin = false,
  showRequestBy = true,
  showReviewBy = false,
  onApprove,
  onReject,
}: {
  requests: Request[];
  isAdmin?: boolean;
  showRequestBy?: boolean;
  showReviewBy?: boolean;
  onApprove?: (
    id: string,
    remark?: string,
  ) => Promise<{ status: string; message?: string }>;
  onReject?: (
    id: string,
    remark?: string,
  ) => Promise<{ status: string; message?: string }>;
}) {
  const { data: session } = useSession();
  const timeZone = session?.user.timeZone;
  const locale = useLocale();
  const [pending, startTransition] = useTransition();
  const router = useRouter();
  const [processState, setProcessState] = useState<{
    requestId: string;
    action: "approve" | "reject";
  } | null>(null);
  const [remark, setRemark] = useState("");

  const getStatusBadge = (status: ClassActionStatus) => {
    switch (status) {
      case ClassActionStatus.PENDING:
        return (
          <Badge
            variant="outline"
            className="bg-yellow-100 text-yellow-800 border-yellow-200"
          >
            Pending
          </Badge>
        );
      case ClassActionStatus.APPROVED:
        return (
          <Badge
            variant="outline"
            className="bg-green-100 text-green-800 border-green-200"
          >
            Approved
          </Badge>
        );
      case ClassActionStatus.REJECTED:
        return (
          <Badge
            variant="outline"
            className="bg-red-100 text-red-800 border-red-200"
          >
            Rejected
          </Badge>
        );
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const getTypeLabel = (type: ClassActionType) => {
    switch (type) {
      case ClassActionType.CANCEL:
        return "Cancellation";
      case ClassActionType.UNDO_CANCEL:
        return "Undo Cancel";
      case ClassActionType.REPLACEMENT:
        return "Replacement";
      case ClassActionType.UPDATE_REPLACEMENT:
        return "Edit Replacement";
      case ClassActionType.DELETE_REPLACEMENT:
        return "Remove Replacement";
      default:
        return type;
    }
  };

  return (
    <div className="rounded-lg border bg-background overflow-hidden">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Type</TableHead>
            <TableHead>Details</TableHead>
            <TableHead>Reason</TableHead>
            {showRequestBy && <TableHead>Requested By</TableHead>}
            <TableHead>Date</TableHead>
            {showReviewBy && <TableHead>Reviewed By</TableHead>}
            <TableHead>Status</TableHead>
            {isAdmin && <TableHead className="text-right">Actions</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {requests.map((req) => (
            <TableRow key={req.id}>
              <TableCell className="font-medium">
                {getTypeLabel(req.type)}
              </TableCell>
              <TableCell>
                <div className="text-sm">
                  <div className="font-semibold">
                    {req.timetable.section.name}
                  </div>
                  <div className="text-muted-foreground text-xs">
                    {req.timetable.section.class.name}
                  </div>
                  <div className="mt-1">
                    {req.type === ClassActionType.CANCEL ||
                    req.type === ClassActionType.UNDO_CANCEL ? (
                      <span className="text-xs">
                        Date:{" "}
                        {req.cancelDate
                          ? formatUserDateTime(req.cancelDate, locale, timeZone)
                          : "-"}
                      </span>
                    ) : (
                      <div className="text-xs">
                        <div>
                          Original:{" "}
                          {req.originalDate
                            ? formatUserDateTime(
                                req.originalDate,
                                locale,
                                timeZone,
                              )
                            : "-"}
                        </div>
                        <div>
                          Replace:{" "}
                          {req.replacementDate
                            ? formatUserDateTime(
                                req.replacementDate,
                                locale,
                                timeZone,
                              )
                            : "-"}
                        </div>
                        <div>
                          Time:{" "}
                          {formatTimetableTimeRange(
                            req.startTime ?? "",
                            req.endTime ?? "",
                            locale,
                            timeZone,
                          )}
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </TableCell>
              <TableCell className="max-w-50 truncate">
                <span className="text-sm" title={req.reason || ""}>
                  {req.reason || "-"}
                </span>
              </TableCell>
              {showRequestBy && (
                <TableCell>
                  <div className="text-sm">{req.requestedBy?.name || "-"}</div>
                </TableCell>
              )}
              <TableCell>
                <div className="text-xs text-muted-foreground">
                  {formatUserDateTime(req.createdAt, locale, timeZone)}
                </div>
              </TableCell>
              {showReviewBy && (
                <TableCell>
                  {req.status !== ClassActionStatus.PENDING && (
                    <div className="text-xs">
                      <div className="text-muted-foreground">
                        By: {req.reviewedBy?.name || "Admin"}
                      </div>
                      {req.reviewRemark && (
                        <div className="italic">
                          &quot;{req.reviewRemark}&quot;
                        </div>
                      )}
                    </div>
                  )}
                </TableCell>
              )}
              <TableCell>{getStatusBadge(req.status)}</TableCell>
              {isAdmin && (
                <TableCell className="text-right">
                  {req.status === ClassActionStatus.PENDING && (
                    <div className="flex justify-end gap-2">
                      <Button
                        size="sm"
                        variant="default"
                        disabled={pending}
                        onClick={() => {
                          setProcessState({
                            requestId: req.id,
                            action: "approve",
                          });
                          setRemark("");
                        }}
                      >
                        Approve
                      </Button>
                      <Button
                        size="sm"
                        variant="destructive"
                        disabled={pending}
                        onClick={() => {
                          setProcessState({
                            requestId: req.id,
                            action: "reject",
                          });
                          setRemark("");
                        }}
                      >
                        Reject
                      </Button>
                    </div>
                  )}
                </TableCell>
              )}
            </TableRow>
          ))}
          {requests.length === 0 && (
            <TableRow>
              <TableCell
                colSpan={isAdmin ? 7 : 6}
                className="py-10 text-center text-sm text-muted-foreground"
              >
                No requests found.
              </TableCell>
            </TableRow>
          )}
        </TableBody>
      </Table>

      <AlertDialog
        open={processState !== null}
        onOpenChange={(open) => {
          if (!open) setProcessState(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              {processState?.action === "approve"
                ? "Approve Request"
                : "Reject Request"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {processState?.action === "approve"
                ? "Are you sure you want to approve this request? You can add an optional remark."
                : "Please provide a reason for rejecting this request."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <label className="text-xs font-medium text-muted-foreground">
              Reason (optional)
            </label>
            <Textarea
              value={remark}
              className="w-full max-h-50"
              rows={3}
              maxLength={500}
              onChange={(event) => setRemark(event.target.value)}
              placeholder="Teacher is on leave"
              disabled={pending}
            />
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              disabled={
                pending || (processState?.action === "reject" && !remark.trim())
              }
              onClick={(e) => {
                e.preventDefault();
                if (!processState) return;
                startTransition(async () => {
                  const result =
                    processState.action === "approve"
                      ? await onApprove!(processState.requestId, remark)
                      : await onReject!(processState.requestId, remark);

                  if (result.status === "error") {
                    toast.error(
                      result.message || `Failed to ${processState.action}.`,
                    );
                  } else {
                    toast.success(`Request ${processState.action}d.`);
                    setProcessState(null);
                    router.refresh();
                  }
                });
              }}
            >
              {pending
                ? "Processing..."
                : processState?.action === "approve"
                  ? "Approve"
                  : "Reject"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
