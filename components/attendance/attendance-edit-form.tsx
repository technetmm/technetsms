"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { AttendanceStatus } from "@/app/generated/prisma/enums";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { SubmitButton } from "@/components/shared/submit-button";

type ActionState = {
  status: "idle" | "success" | "error";
  message?: string;
  msgID?: number;
};

type Props = {
  title: string;
  backHref: string;
  action: (prev: ActionState, formData: FormData) => Promise<ActionState>;
  attendance: {
    id: string;
    date: Date;
    status: AttendanceStatus;
    remark?: string | null;
    personLabel: string;
    sectionLabel: string;
  };
};

function toDateInput(value: Date) {
  return value.toISOString().slice(0, 10);
}

export function AttendanceEditForm({
  title,
  backHref,
  action,
  attendance,
}: Props) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    action,
    { status: "idle" },
  );
  const lastHandledKeyRef = useRef<string>("");
  const [remarkLength, setRemarkLength] = useState(attendance.remark?.length ?? 0);

  useEffect(() => {
    if (pending) lastHandledKeyRef.current = "";
  }, [pending]);

  useEffect(() => {
    if (state.status === "idle") return;

    const key = `${state.msgID}:${state.status}:${state.message ?? ""}`;
    if (lastHandledKeyRef.current === key) return;
    lastHandledKeyRef.current = key;

    if (state.status === "success") {
      toast.success(state.message ?? "Attendance updated.");
      router.push(backHref);
      router.refresh();
    }
    if (state.status === "error") {
      toast.error(state.message ?? "Failed to update attendance.");
    }
  }, [backHref, router, state]);

  return (
    <form action={formAction} className="space-y-6">
      <input type="hidden" name="id" value={attendance.id} />

      <Card>
        <CardHeader>
          <CardTitle>{title}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 md:grid-cols-2">
          <div className="grid gap-2">
            <Label>Date</Label>
            <div className="text-sm rounded-md border px-3 py-2 bg-muted">
              {toDateInput(attendance.date)}
            </div>
          </div>
          <div className="grid gap-2">
            <Label>Status</Label>
            <Select name="status" defaultValue={attendance.status}>
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select status" />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectItem value={AttendanceStatus.PRESENT}>Present</SelectItem>
                <SelectItem value={AttendanceStatus.ABSENT}>Absent</SelectItem>
                <SelectItem value={AttendanceStatus.LATE}>Late</SelectItem>
                <SelectItem value={AttendanceStatus.LEAVE}>Leave</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-2">
            <Label>Student / Staff</Label>
            <div className="text-sm rounded-md border px-3 py-2 bg-muted">
              {attendance.personLabel}
            </div>
          </div>
          <div className="grid gap-2">
            <Label>Section</Label>
            <div className="text-sm rounded-md border px-3 py-2 bg-muted">
              {attendance.sectionLabel}
            </div>
          </div>

          <div className="grid gap-2 md:col-span-2">
            <Label htmlFor="formRemark">Remark</Label>
            <Textarea
              id="formRemark"
              name="remark"
              defaultValue={attendance.remark ?? ""}
              className="w-full max-h-50"
              rows={3}
              maxLength={500}
              onChange={(e) => setRemarkLength(e.target.value.length)}
            />
            <div className="text-xs text-muted-foreground text-right">
              {remarkLength}/500
            </div>
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <SubmitButton label="Save" loadingLabel="Saving" />
      </div>
    </form>
  );
}

