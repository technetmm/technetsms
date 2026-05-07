"use client";

import { useEffect, useCallback } from "react";
import { toast } from "sonner";
import { useRouter, usePathname } from "next/navigation";

/**
 * Listens for incoming push notification events (forwarded from the service
 * worker) with payloadType starting with "timetable-slot" or "timetable-class".
 *
 * If the user is on a timetable page, the page is auto-refreshed.
 * Otherwise a toast with a manual "Refresh" button is shown.
 *
 * Mount this component once in AppShell (alongside DeviceApprovalListener).
 */
export function TimetableSlotListener() {
  const router = useRouter();
  const pathname = usePathname();

  const onPushNotification = useCallback(
    (event: Event) => {
      const customEvent = event as CustomEvent<{ payloadType?: string }>;
      const payloadType = customEvent.detail?.payloadType ?? "";
      if (
        !payloadType.startsWith("timetable-slot") &&
        !payloadType.startsWith("timetable-class")
      ) {
        return;
      }

      // Derive a user-friendly message from the payload type.
      let message = "A timetable slot has been updated.";
      if (payloadType === "timetable-slot-created") {
        message = "A new timetable slot has been added.";
      } else if (payloadType === "timetable-slot-updated") {
        message = "A timetable slot has been updated.";
      } else if (payloadType === "timetable-slot-deleted") {
        message = "A timetable slot has been removed.";
      } else if (payloadType === "timetable-class-cancelled") {
        message = "A class has been cancelled.";
      } else if (payloadType === "timetable-class-uncancelled") {
        message = "A class cancellation has been removed.";
      }

      // If the user is currently on a timetable page, auto-refresh.
      const isOnTimetablePage = pathname.includes("/timetable");
      if (isOnTimetablePage) {
        router.refresh();
        toast(message);
        return;
      }

      toast(message, {
        action: {
          label: "Refresh",
          onClick: () => router.refresh(),
        },
      });
    },
    [router, pathname],
  );

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    window.addEventListener("sms:push-notification", onPushNotification);
    return () => {
      window.removeEventListener("sms:push-notification", onPushNotification);
    };
  }, [onPushNotification]);

  return null;
}
