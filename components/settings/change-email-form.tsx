"use client";

import { useEffect, useRef, useState } from "react";
import { useActionState } from "react";
import { useFormStatus } from "react-dom";
import { useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  ActionState,
  initiateEmailChangeAction,
} from "@/app/[locale]/(school)/school/settings/actions";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { PasswordInput } from "@/components/ui/password-input";
import { useRouter } from "next/navigation";

const initialState = { status: "idle" as const };

function SubmitButton() {
  const t = useTranslations("SettingsChangeEmailForm");
  const { pending } = useFormStatus();
  return (
    <Button type="submit" disabled={pending}>
      {pending ? t("buttons.sending") : t("buttons.submit")}
    </Button>
  );
}

export function ChangeEmailForm({ currentEmail }: { currentEmail: string }) {
  const router = useRouter();
  const t = useTranslations("SettingsChangeEmailForm");
  const formRef = useRef<HTMLFormElement | null>(null);
  const [state, formAction, pending] = useActionState<ActionState, FormData>(
    initiateEmailChangeAction,
    initialState,
  );
  const [newEmail, setNewEmail] = useState("");
  const lastHandledKeyRef = useRef<string>("");

  useEffect(() => {
    if (pending) lastHandledKeyRef.current = "";
  }, [pending]);

  useEffect(() => {
    if (state.status === "idle") return;

    const key = `${state.msgID}:${state.status}:${state.message ?? ""}`;
    if (lastHandledKeyRef.current === key) return;
    lastHandledKeyRef.current = key;

    if (state.status === "success") {
      toast.success(state.message ?? t("messages.verificationSent"));
      if (newEmail) {
        router.push(
          `/verify-email?email=${encodeURIComponent(newEmail)}&type=change_email`,
        );
      }
    }

    if (state.status === "error") {
      toast.error(state.message ?? t("messages.updateFailed"));
    }
  }, [router, state, t, newEmail]);

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("title")}</CardTitle>
        <CardDescription>{t("description")}</CardDescription>
      </CardHeader>
      <CardContent>
        <form ref={formRef} action={formAction} className="space-y-4">
          <div className="grid gap-2">
            <Label htmlFor="current-email">{t("fields.currentEmail")}</Label>
            <Input
              id="current-email"
              value={currentEmail}
              readOnly
              className="bg-muted/40"
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="new-email">{t("fields.newEmail")}</Label>
            <Input
              id="new-email"
              name="newEmail"
              type="email"
              required
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="email-password">
              {t("fields.confirmPassword")}
            </Label>
            <PasswordInput
              id="email-password"
              name="password"
              required
            />
          </div>
          <div className="flex justify-end">
            <SubmitButton />
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
