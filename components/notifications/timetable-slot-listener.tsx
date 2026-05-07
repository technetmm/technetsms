"use client";

import { useEffect, useCallback } from "react";
import { toast } from "sonner";
import { useRouter, usePathname } from "next/navigation";

/**
 * Listens for incoming push notification events (forwarded from the service
 * worker) with payloadType starting with "timetable-slot", "timetable-class",
 * "section-", "enrollment-", or "invoice-".
 *
 * If the user is on a relevant page, the page is auto-refreshed.
 * Otherwise a toast with a manual "Refresh" button is shown.
 *
 * Mount this component once in AppShell (alongside DeviceApprovalListener).
 */
export function TimetableSlotListener() {
  const router = useRouter();
  const pathname = usePathname();

  const onPushNotification = useCallback(
    (event: Event) => {
      const customEvent = event as CustomEvent<{
        payloadType?: string;
        title?: string;
        body?: string;
      }>;
      const payloadType = customEvent.detail?.payloadType ?? "";
      const eventTitle = customEvent.detail?.title;
      const eventBody = customEvent.detail?.body;

      const prefixes = [
        "timetable-slot",
        "timetable-class",
        "section-",
        "enrollment-",
        "invoice-",
      ];

      if (!prefixes.some((p) => payloadType.startsWith(p))) {
        return;
      }

      // Derive a user-friendly message from the payload type.
      let message = eventBody || eventTitle || "System update received.";
      let relevantPathPart = "";

      if (payloadType.startsWith("timetable-")) {
        relevantPathPart = "/timetable";
        if (!eventBody) {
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
        }
      } else if (payloadType.startsWith("section-")) {
        relevantPathPart = "/sections";
        if (!eventBody) {
          if (payloadType === "section-teacher-assigned") {
            message = "A teacher has been assigned to a section.";
          } else if (payloadType === "section-teacher-unassigned") {
            message = "A teacher has been unassigned from a section.";
          }
        }
      } else if (payloadType.startsWith("enrollment-")) {
        relevantPathPart = "/enrollments";
        if (!eventBody) {
          if (payloadType === "enrollment-student-enrolled") {
            message = "New student enrollment received.";
          } else if (payloadType === "enrollment-status-updated") {
            message = "An enrollment status has been updated.";
          } else if (payloadType === "enrollment-progress-updated") {
            message = "Student progress has been updated.";
          }
        }
        if (payloadType === "enrollment-progress-updated") {
          relevantPathPart = "/sections"; // Progress is often viewed in section details
        }
      } else if (payloadType.startsWith("invoice-")) {
        relevantPathPart = "/invoices";
        if (!eventBody) {
          if (payloadType === "invoice-generated") {
            message = "A new invoice has been generated.";
          } else if (payloadType === "invoice-payment-added") {
            message = "A payment has been added to an invoice.";
          }
        }
        if (payloadType === "invoice-payment-added") {
          relevantPathPart = "/payments";
        }
      }

      // If the user is currently on a relevant page, auto-refresh.
      const isRelevantPage =
        relevantPathPart && pathname.includes(relevantPathPart);
      const isDashboard = pathname.includes("/dashboard");

      if (isRelevantPage || isDashboard) {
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
