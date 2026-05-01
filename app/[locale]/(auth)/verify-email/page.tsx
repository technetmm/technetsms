import { getTranslations } from "next-intl/server";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";
import { VerifyEmailChangeForm } from "@/components/auth/verify-email-change-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";
import {
  CheckEmailType,
  checkEmailVerified,
} from "@/app/(school)/school/settings/actions";

export default async function VerifyEmailPage({
  searchParams,
}: {
  searchParams: Promise<{
    email?: string;
    emailSend?: string;
    type?: string;
  }>;
}) {
  const t = await getTranslations("VerifyEmailPage");
  const params = await searchParams;
  const initialEmail =
    typeof params.email === "string" ? params.email.trim().toLowerCase() : "";
  const emailSendFailed = params.emailSend === "failed";
  const verificationType: CheckEmailType =
    params.type === "change_email" ? "change_email" : "sign_up";

  await checkEmailVerified({
    email: initialEmail,
    type: params.type as CheckEmailType,
  });

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>
          {verificationType === "change_email"
            ? t("emailChangeTitle")
            : t("title")}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {verificationType === "change_email"
            ? t("emailChangeDescription")
            : t("description")}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {verificationType === "change_email" ? (
          <VerifyEmailChangeForm initialEmail={initialEmail} />
        ) : (
          <VerifyEmailForm
            initialEmail={initialEmail}
            emailSendFailed={emailSendFailed}
          />
        )}
        <p className="text-center text-sm text-muted-foreground">
          {t("alreadyVerified")}{" "}
          <Link
            href="/login"
            className="font-medium text-primary underline-offset-4 hover:underline"
          >
            {t("signIn")}
          </Link>
        </p>
      </CardContent>
    </Card>
  );
}
