"use client";

import { useActionState, useEffect, useState } from "react";
import { RefreshCwIcon } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { toast } from "sonner";
import {
  verifyEmailChangeAction,
  resendEmailChangeCodeAction,
  type ActionState,
} from "@/app/[locale]/(school)/school/settings/actions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  InputOTP,
  InputOTPGroup,
  InputOTPSeparator,
  InputOTPSlot,
} from "@/components/ui/input-otp";
import { Label } from "@/components/ui/label";
import { useRouter } from "@/i18n/navigation";
import { REGEXP_ONLY_DIGITS } from "input-otp";
import { signOut } from "next-auth/react";

const initialState: ActionState = { status: "idle" };

export function VerifyEmailChangeForm({
  initialEmail,
}: {
  initialEmail: string;
}) {
  const router = useRouter();
  const t = useTranslations("VerifyEmailForm");
  const locale = useLocale();
  const [email, setEmail] = useState(initialEmail);
  const [code, setCode] = useState("");
  const [verifyState, verifyAction] = useActionState(
    verifyEmailChangeAction,
    initialState,
  );
  const [resendState, resendAction] = useActionState(
    resendEmailChangeCodeAction,
    initialState,
  );

  useEffect(() => {
    if (verifyState.status === "success") {
      toast.success(verifyState.message ?? t("messages.verified"));
      signOut({ callbackUrl: `/${locale}/login` });
      return;
    }

    if (verifyState.status === "error" && verifyState.message) {
      toast.error(verifyState.message);
    }
  }, [locale, router, t, verifyState]);

  useEffect(() => {
    if (resendState.status === "success" && resendState.message) {
      toast.success(resendState.message);
      return;
    }

    if (resendState.status === "error") {
      const suffix = resendState.msgID
        ? ` (${resendState.msgID}${t("secondsSuffix")})`
        : "";
      toast.error(
        `${resendState.message ?? t("messages.resendFailed")}${suffix}`,
      );
    }
  }, [resendState, t]);

  return (
    <div className="space-y-5">
      <form action={verifyAction} className="space-y-5">
        <div className="grid gap-2">
          <Label htmlFor="verify-email">{t("fields.email")}</Label>
          <Input
            id="verify-email"
            name="newEmail"
            type="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            required
          />
        </div>

        <div className="grid gap-2">
          <div className="flex items-center justify-between">
            <Label htmlFor="verify-code">{t("fields.code")}</Label>
            <Button
              type="submit"
              form="resend-code-form"
              variant="outline"
              size="xs"
            >
              <RefreshCwIcon />
              {t("buttons.resend")}
            </Button>
          </div>
          <InputOTP
            id="verify-code"
            name="code"
            value={code}
            onChange={setCode}
            maxLength={6}
            pattern={REGEXP_ONLY_DIGITS}
            inputMode="numeric"
            required
            autoComplete="one-time-code"
          >
            <InputOTPGroup className="*:data-[slot=input-otp-slot]:h-11 *:data-[slot=input-otp-slot]:w-10 *:data-[slot=input-otp-slot]:text-base sm:*:data-[slot=input-otp-slot]:h-12 sm:*:data-[slot=input-otp-slot]:w-11 sm:*:data-[slot=input-otp-slot]:text-lg">
              <InputOTPSlot index={0} />
              <InputOTPSlot index={1} />
              <InputOTPSlot index={2} />
            </InputOTPGroup>
            <InputOTPSeparator className="mx-2" />
            <InputOTPGroup className="*:data-[slot=input-otp-slot]:h-11 *:data-[slot=input-otp-slot]:w-10 *:data-[slot=input-otp-slot]:text-base sm:*:data-[slot=input-otp-slot]:h-12 sm:*:data-[slot=input-otp-slot]:w-11 sm:*:data-[slot=input-otp-slot]:text-lg">
              <InputOTPSlot index={3} />
              <InputOTPSlot index={4} />
              <InputOTPSlot index={5} />
            </InputOTPGroup>
          </InputOTP>
        </div>

        <Button type="submit" className="w-full">
          {t("buttons.verify")}
        </Button>
      </form>

      <form id="resend-code-form" action={resendAction}>
        <input type="hidden" name="newEmail" value={email} readOnly />
      </form>
    </div>
  );
}
