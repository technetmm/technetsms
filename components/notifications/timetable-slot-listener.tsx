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
        "timetable-replacement-class",
        "class-action-request-",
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
          } else if (payloadType === "timetable-replacement-class-created") {
            message = "A replacement class has been scheduled.";
          } else if (payloadType === "timetable-replacement-class-updated") {
            message = "A replacement class has been updated.";
          } else if (payloadType === "timetable-replacement-class-deleted") {
            message = "A replacement class has been cancelled.";
          }
        }
      } else if (payloadType.startsWith("class-action-request-")) {
        relevantPathPart = pathname.includes("/school/")
          ? "/school/class-action-requests"
          : "/teacher/requests";
        if (!eventBody) {
          if (payloadType === "class-action-request-created") {
            message = "A new class action request has been received.";
          } else if (payloadType === "class-action-request-approved") {
            message = "Your class action request has been approved.";
          } else if (payloadType === "class-action-request-rejected") {
            message = "Your class action request has been rejected.";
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
        relevantPathPart &&
        (pathname.includes(relevantPathPart) ||
          pathname.includes("/school/timetable") ||
          pathname.includes("/teacher/timetable") ||
          pathname.includes("/student/timetable") ||
          pathname.includes("/school/class-action-requests") ||
          pathname.includes("/teacher/requests"));
      const isDashboard = pathname.includes("/dashboard");

      console.log(
        "Working in:",
        pathname,
        "Relevant page:",
        isRelevantPage,
        "Dashboard:",
        isDashboard,
      );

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

  // Function to check and process stored background notifications
  const checkAndProcessStoredNotifications = useCallback(async () => {
    if (typeof window === "undefined") return;

    try {
      const request = indexedDB.open("SMSNotificationsDB", 1);
      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains("notifications")) return;

        const transaction = db.transaction(["notifications"], "readwrite");
        const store = transaction.objectStore("notifications");
        const getAllRequest = store.getAll();

        getAllRequest.onsuccess = () => {
          const notifications = getAllRequest.result;
          if (notifications.length > 0) {
            // Process each stored notification
            notifications.forEach((notification: any) => {
              const customEvent = new CustomEvent("sms:push-notification", {
                detail: {
                  payloadType: notification.payloadType,
                  title: notification.title,
                  body: notification.body,
                },
              });
              onPushNotification(customEvent);
            });

            // Clear processed notifications
            const clearRequest = store.clear();
            clearRequest.onsuccess = () => {
              console.log("Processed and cleared background notifications");
            };
          }
        };
      };

      request.onerror = () => {
        console.error("Failed to open notifications database:", request.error);
      };
    } catch (error) {
      console.error("Error checking stored notifications:", error);
    }
  }, [onPushNotification]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    // Listen for custom events (for manual testing)
    window.addEventListener("sms:push-notification", onPushNotification);

    // Listen for messages from Firebase service worker
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type === "sms:push-notification") {
        // Convert message event to custom event format
        const customEvent = new CustomEvent("sms:push-notification", {
          detail: event.data.detail,
        });
        onPushNotification(customEvent);
      }
    };

    window.addEventListener("message", onMessage);

    // Check for stored background notifications when app becomes visible/active
    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        checkAndProcessStoredNotifications();
      }
    };

    // Also check on window focus
    const handleFocus = () => {
      checkAndProcessStoredNotifications();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    // Check immediately on mount in case app is already active
    checkAndProcessStoredNotifications();

    return () => {
      window.removeEventListener("sms:push-notification", onPushNotification);
      window.removeEventListener("message", onMessage);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [onPushNotification, checkAndProcessStoredNotifications]);

  return null;
}
