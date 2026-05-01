import { getTranslations } from "next-intl/server";
import { VerifyEmailForm } from "@/components/auth/verify-email-form";
import { VerifyEmailChangeForm } from "@/components/auth/verify-email-change-form";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Link } from "@/i18n/navigation";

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
  const verificationType =
    params.type === "email_change" ? "email_change" : "signup";

  return (
    <Card className="w-full">
      <CardHeader>
        <CardTitle>
          {verificationType === "email_change"
            ? t("emailChangeTitle")
            : t("title")}
        </CardTitle>
        <p className="text-sm text-muted-foreground">
          {verificationType === "email_change"
            ? t("emailChangeDescription")
            : t("description")}
        </p>
      </CardHeader>
      <CardContent className="space-y-4">
        {verificationType === "email_change" ? (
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
