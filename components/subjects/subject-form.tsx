"use client";

import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { SubjectActionState } from "@/app/(school)/school/subjects/actions";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SubmitButton } from "@/components/shared/submit-button";
import { useTranslations } from "next-intl";

const initialState: SubjectActionState = { status: "idle" };

type SubjectFormProps = {
  mode: "create" | "edit";
  action: (
    prevState: SubjectActionState,
    formData: FormData,
  ) => Promise<SubjectActionState>;
  initialData?: {
    id: string;
    name: string;
  };
};

export function SubjectForm({ mode, action, initialData }: SubjectFormProps) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState<
    SubjectActionState,
    FormData
  >(action, initialState);
  const lastHandledKeyRef = useRef<string>("");

  const t = useTranslations(
    mode === "create"
      ? "SchoolEntities.subjects.create"
      : "SchoolEntities.subjects.edit",
  );

  useEffect(() => {
    if (pending) {
      lastHandledKeyRef.current = "";
    }
  }, [pending]);

  useEffect(() => {
    if (state.status === "idle") return;

    const key = `${state.msgID}:${state.status}:${state.message ?? ""}`;
    if (lastHandledKeyRef.current === key) return;
    lastHandledKeyRef.current = key;

    if (state.status === "success") {
      toast.success(state.message ?? t("saveSuccess"));
      router.push("/school/subjects");
    }
    if (state.status === "error") {
      toast.error(state.message ?? t("saveError"));
    }
  }, [router, state, t]);

  return (
    <form action={formAction} className="space-y-6">
      {mode === "edit" && initialData ? (
        <input type="hidden" name="id" value={initialData.id} />
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>{t("title")}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="name">{t("form.nameLabel")}</Label>
            <Input
              id="name"
              name="name"
              placeholder={t("form.namePlaceholder")}
              defaultValue={initialData?.name ?? ""}
              required
            />
          </div>
        </CardContent>
      </Card>

      <div className="flex justify-end">
        <SubmitButton
          label={
            mode === "create" ? t("form.createButton") : t("form.editButton")
          }
          loadingLabel={
            mode === "create" ? t("form.createLoading") : t("form.editLoading")
          }
        />
      </div>
    </form>
  );
}
