"use client";

import { useSession } from "next-auth/react";
import { Globe } from "lucide-react";

export function TimezoneDisplay() {
  const { data: session } = useSession();

  const timezone =
    session?.user?.timeZone || Intl.DateTimeFormat().resolvedOptions().timeZone;

  return (
    <div className="flex items-center gap-2 text-sm text-muted-foreground">
      <Globe className="h-4 w-4" />
      <span>Timezone: {timezone}</span>
    </div>
  );
}
