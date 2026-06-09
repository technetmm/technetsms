"use client";

import { useActionState, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { useTranslations } from "next-intl";
import {
  createTransferAction,
  type TransferActionState,
} from "@/app/[locale]/(school)/school/section-transfers/actions";
import { SubmitButton } from "@/components/shared/submit-button";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const initialState: TransferActionState = { status: "idle" };

export function CreateTransferForm({
  options,
}: {
  options: {
    students: Array<{
      id: string;
      name: string;
      enrollments: Array<{ sectionId: string }>;
    }>;
    sections: Array<{
      id: string;
      name: string;
      class: { name: string };
    }>;
  };
}) {
  const t = useTranslations("SchoolEntities.transfers.create.form");
  const router = useRouter();
  const [state, formAction] = useActionState(createTransferAction, initialState);
  
  const [selectedStudentId, setSelectedStudentId] = useState<string>("");
  const selectedStudent = options.students.find(s => s.id === selectedStudentId);

  useEffect(() => {
    if (state.status === "success") {
      toast.success(state.message);
      router.push("/school/section-transfers");
    }
    if (state.status === "error") {
      toast.error(state.message);
    }
  }, [router, state]);

  // Filter out sections the student is currently enrolled in
  const enrolledSectionIds = selectedStudent?.enrollments.map(e => e.sectionId) || [];
  
  return (
    <form action={formAction} className="space-y-6 text-left">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <Label htmlFor="studentId">{t("student")}</Label>
          <select
            id="studentId"
            name="studentId"
            required
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
            value={selectedStudentId}
            onChange={(e) => setSelectedStudentId(e.target.value)}
          >
            <option value="" disabled>{t("studentPlaceholder")}</option>
            {options.students.map((student) => (
              <option key={student.id} value={student.id}>
                {student.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="fromSectionId">{t("fromSection")}</Label>
          <select
            id="fromSectionId"
            name="fromSectionId"
            required
            disabled={!selectedStudentId}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <option value="" disabled>{t("fromSectionPlaceholder")}</option>
            {options.sections
              .filter(sec => enrolledSectionIds.includes(sec.id))
              .map((section) => (
              <option key={section.id} value={section.id}>
                {section.class.name} • {section.name}
              </option>
            ))}
          </select>
          {selectedStudentId && enrolledSectionIds.length === 0 && (
            <p className="text-xs text-destructive">Student is not currently enrolled in any active section.</p>
          )}
        </div>

        <div className="space-y-2">
          <Label htmlFor="toSectionId">{t("toSection")}</Label>
          <select
            id="toSectionId"
            name="toSectionId"
            required
            disabled={!selectedStudentId}
            className="flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50"
          >
            <option value="" disabled>{t("toSectionPlaceholder")}</option>
            {options.sections
              .filter(sec => !enrolledSectionIds.includes(sec.id))
              .map((section) => (
              <option key={section.id} value={section.id}>
                {section.class.name} • {section.name}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <Label htmlFor="effectiveDate">{t("effectiveDate")}</Label>
          <Input
            type="date"
            id="effectiveDate"
            name="effectiveDate"
            required
            defaultValue={new Date().toISOString().split("T")[0]}
          />
        </div>

        <div className="space-y-2 md:col-span-2">
          <Label htmlFor="reason">{t("reason")}</Label>
          <Textarea
            id="reason"
            name="reason"
            placeholder={t("reasonPlaceholder")}
            rows={3}
          />
        </div>
      </div>

      <div className="flex justify-end gap-2">
        <SubmitButton label={t("submit")} loadingLabel={t("submitting")} />
      </div>
    </form>
  );
}
