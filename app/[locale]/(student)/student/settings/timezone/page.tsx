import { getTranslations } from "next-intl/server";
import { TimezoneChange } from "@/components/settings/timezone-change";

export default async function StudentTimezonePage() {
  const t = await getTranslations("StudentSettingsTimezone");

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight">Timezone Settings</h1>
        <p className="text-muted-foreground">
          Manage your timezone preferences for accurate time display.
        </p>
      </div>
      <TimezoneChange />
    </div>
  );
}
