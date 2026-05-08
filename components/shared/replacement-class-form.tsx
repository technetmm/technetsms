"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

type TimetableOption = {
  id: string;
  label: string;
  defaultStartTime?: string;
  defaultEndTime?: string;
};

type FormData = {
  id?: string;
  timetableId: string;
  originalDate: string;
  replacementDate: string;
  startTime: string;
  endTime: string;
  room?: string;
  remark?: string;
};

export function ReplacementClassForm({
  mode,
  title,
  submitLabel,
  cancelPath,
  timetableOptions,
  initialData,
  onSubmit,
}: {
  mode: "create" | "edit";
  title?: string;
  submitLabel?: string;
  cancelPath: string;
  timetableOptions: TimetableOption[];
  initialData: FormData;
  onSubmit: (
    input: FormData,
  ) => Promise<{ status: "success" | "error"; message?: string }>;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [form, setForm] = useState<FormData>(initialData);

  return (
    <div className="rounded-lg border bg-background p-4 md:p-6">
      {title ? <h2 className="mb-4 text-base font-semibold">{title}</h2> : null}
      <form
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          startTransition(async () => {
            const result = await onSubmit({
              ...form,
              id: form.id || undefined,
              room: form.room?.trim() ? form.room.trim() : undefined,
              remark: form.remark?.trim() ? form.remark.trim() : undefined,
            });
            if (result.status === "error") {
              toast.error(
                result.message ?? "Unable to save replacement class.",
              );
              return;
            }
            toast.success(result.message ?? "Saved successfully.");
            router.push(cancelPath);
            router.refresh();
          });
        }}
      >
        <div className="space-y-2">
          <Label htmlFor="timetableId">Cancelled timetable slot</Label>
          <select
            id="timetableId"
            className="w-full rounded-md border bg-background px-3 py-2 text-sm"
            value={form.timetableId}
            onChange={(event) => {
              const timetableId = event.target.value;
              const option = timetableOptions.find(
                (item) => item.id === timetableId,
              );
              setForm((prev) => ({
                ...prev,
                timetableId,
                startTime: option?.defaultStartTime ?? prev.startTime,
                endTime: option?.defaultEndTime ?? prev.endTime,
              }));
            }}
            disabled={pending}
            required
          >
            <option value="">Select slot</option>
            {timetableOptions.map((option) => (
              <option key={option.id} value={option.id}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="originalDate">Original cancelled date</Label>
            <Input
              id="originalDate"
              type="date"
              value={form.originalDate}
              onChange={(event) =>
                setForm((prev) => ({
                  ...prev,
                  originalDate: event.target.value,
                }))
              }
              disabled={pending}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="replacementDate">Replacement date</Label>
            <Input
              id="replacementDate"
              type="date"
              value={form.replacementDate}
              onChange={(event) =>
                setForm((prev) => ({
                  ...prev,
                  replacementDate: event.target.value,
                }))
              }
              disabled={pending}
              required
            />
          </div>
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2">
            <Label htmlFor="startTime">Start time</Label>
            <Input
              id="startTime"
              type="time"
              value={form.startTime}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, startTime: event.target.value }))
              }
              disabled={pending}
              required
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="endTime">End time</Label>
            <Input
              id="endTime"
              type="time"
              value={form.endTime}
              onChange={(event) =>
                setForm((prev) => ({ ...prev, endTime: event.target.value }))
              }
              disabled={pending}
              required
            />
          </div>
        </div>

        <div className="space-y-2">
          <Label htmlFor="room">Room (optional)</Label>
          <Input
            id="room"
            value={form.room ?? ""}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, room: event.target.value }))
            }
            disabled={pending}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="remark">Remark (optional)</Label>
          <Textarea
            id="remark"
            value={form.remark ?? ""}
            onChange={(event) =>
              setForm((prev) => ({ ...prev, remark: event.target.value }))
            }
            disabled={pending}
          />
        </div>

        <div className="flex gap-2">
          <Button type="submit" disabled={pending}>
            {pending
              ? "Saving..."
              : (submitLabel ?? (mode === "create" ? "Create" : "Update"))}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => router.push(cancelPath)}
            disabled={pending}
          >
            Cancel
          </Button>
        </div>
      </form>
    </div>
  );
}
