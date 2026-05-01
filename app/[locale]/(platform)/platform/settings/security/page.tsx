import { getLocale, getTranslations } from "next-intl/server";
import { getServerAuth } from "@/auth";
import { prisma } from "@/lib/prisma";
import { SecuritySettings } from "@/components/settings/security-settings";
import { redirect } from "@/i18n/navigation";
import { resolveEffectiveTimeZone } from "@/lib/time-zone";
import { formatUserDateTime } from "@/lib/formatter";

export default async function PlatformSecurityPage() {
  const locale = await getLocale();
  const t = await getTranslations("SettingsPages.security");
  const session = await getServerAuth();
  const sessionUser = session?.user;
  if (!sessionUser?.id) {
    redirect({ href: "/login", locale });
  }
  const verifiedSessionUser = sessionUser!;

  const user = await prisma.user.findUnique({
    where: { id: verifiedSessionUser.id },
    select: { twoFactorEnabled: true, updatedAt: true, timeZone: true },
  });

  if (!user) {
    redirect({ href: "/login", locale });
  }
  const currentUser = user!;

  const effectiveTimeZone = resolveEffectiveTimeZone(currentUser.timeZone);
  const lastLogin = formatUserDateTime(
    currentUser.updatedAt ?? new Date(),
    locale,
    effectiveTimeZone,
  );

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {t("eyebrow")}
        </p>
        <h2 className="text-2xl font-semibold">{t("title")}</h2>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
      </div>
      <SecuritySettings
        lastLogin={lastLogin}
        lastLoginIso={currentUser.updatedAt.toISOString()}
        timeZone={effectiveTimeZone}
        twoFactorEnabled={currentUser.twoFactorEnabled}
      />
    </div>
  );
}
