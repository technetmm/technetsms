"use client";

import { useEffect, useRef, useState } from "react";
import {
  getTimetableSlotStartsInMinutes,
  isTimetableSlotStartingSoon,
} from "@/lib/timetable-highlight";
import { useTimetableNowContext } from "@/hooks/use-timetable-now-context";
import { useTranslations } from "next-intl";
import {
  isRealtimeStreamSupported,
  subscribeRealtimeSnapshots,
} from "@/lib/realtime/client";
import type { RealtimeReminderSlot } from "@/lib/realtime/types";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { ExternalLinkIcon, ClockIcon } from "lucide-react";
import { UserRole } from "@/app/generated/prisma/enums";

type ReminderSlot = RealtimeReminderSlot;

const REMINDER_STORAGE_KEY = "reminder_notified_keys_v1";

function playReminderSound() {
  if (typeof window === "undefined") {
    return;
  }

  const AudioContextCtor =
    window.AudioContext ||
    (window as typeof window & { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;

  if (!AudioContextCtor) {
    return;
  }

  const context = new AudioContextCtor();
  const now = context.currentTime;
  const notes = [880, 988];

  for (let i = 0; i < notes.length; i += 1) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = "sine";
    oscillator.frequency.value = notes[i] ?? 880;
    gain.gain.setValueAtTime(0.0001, now + i * 0.18);
    gain.gain.exponentialRampToValueAtTime(0.16, now + i * 0.18 + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + i * 0.18 + 0.16);
    oscillator.connect(gain);
    gain.connect(context.destination);
    oscillator.start(now + i * 0.18);
    oscillator.stop(now + i * 0.18 + 0.17);
  }

  void context.close();
}

function vibrateReminderPattern() {
  if (typeof window === "undefined" || !("vibrate" in navigator)) {
    return;
  }
  navigator.vibrate([200, 100, 200]);
}

function getLocalDateKey(now: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const year = parts.find((part) => part.type === "year")?.value ?? "1970";
  const month = parts.find((part) => part.type === "month")?.value ?? "01";
  const day = parts.find((part) => part.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

function readStoredReminderKeys() {
  if (typeof window === "undefined") {
    return new Set<string>();
  }

  try {
    const raw = window.localStorage.getItem(REMINDER_STORAGE_KEY);
    if (!raw) {
      return new Set<string>();
    }

    const parsed = JSON.parse(raw) as { keys?: string[] };
    return new Set(parsed.keys ?? []);
  } catch {
    return new Set<string>();
  }
}

function writeStoredReminderKeys(keys: Set<string>) {
  if (typeof window === "undefined") {
    return;
  }

  try {
    window.localStorage.setItem(
      REMINDER_STORAGE_KEY,
      JSON.stringify({ keys: Array.from(keys) }),
    );
  } catch {
    // Ignore localStorage failures.
  }
}

export function ReminderListener({
  role,
  timeZone,
}: {
  role: string;
  timeZone?: string;
}) {
  const supportsReminderRole = role === "TEACHER" || role === "STUDENT";
  const [slots, setSlots] = useState<ReminderSlot[]>([]);
  const [dialogSlot, setDialogSlot] = useState<ReminderSlot | null>(null);
  const nowContext = useTimetableNowContext(timeZone);
  const t = useTranslations("TeacherSite.dashboard.timetable");
  const notifiedSlotKeysRef = useRef(new Set<string>());

  useEffect(() => {
    if (!supportsReminderRole || typeof window === "undefined") {
      return;
    }

    if (isRealtimeStreamSupported()) {
      return subscribeRealtimeSnapshots((snapshot) => {
        setSlots(snapshot.reminderSlots);
      });
    }

    const fetchSlots = async () => {
      try {
        const response = await fetch("/api/reminder-slots", {
          cache: "no-store",
        });
        if (!response.ok) {
          return;
        }

        const data = (await response.json()) as { items?: ReminderSlot[] };
        setSlots(data.items ?? []);
      } catch {
        // Ignore fetch failures and try again on next interval.
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void fetchSlots();
      }
    };

    void fetchSlots();
    const intervalId = window.setInterval(fetchSlots, 15_000);
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);

    return () => {
      window.clearInterval(intervalId);
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [role, supportsReminderRole]);

  useEffect(() => {
    if (!supportsReminderRole || !nowContext || typeof window === "undefined") {
      return;
    }

    if (!("Notification" in window)) {
      return;
    }

    const isUserActiveInSystem =
      typeof document !== "undefined" &&
      document.visibilityState === "visible" &&
      document.hasFocus();
    if (!isUserActiveInSystem) {
      return;
    }

    const soonSlots = slots.filter((slot) =>
      isTimetableSlotStartingSoon(slot, nowContext),
    );
    if (soonSlots.length === 0) {
      return;
    }

    const dateKey = getLocalDateKey(new Date());
    const storedKeys = readStoredReminderKeys();
    const todayKeyPrefix = `${dateKey}:`;
    const persistedKeys = new Set<string>(
      Array.from(storedKeys).filter((key) => key.startsWith(todayKeyPrefix)),
    );

    for (const slot of soonSlots) {
      const reminderKey = `${dateKey}:${nowContext.dayOfWeek}:${slot.id}:${slot.startTime}`;
      if (
        notifiedSlotKeysRef.current.has(reminderKey) ||
        persistedKeys.has(reminderKey)
      ) {
        continue;
      }

      const startsInMinutes = getTimetableSlotStartsInMinutes(slot, nowContext);
      if (startsInMinutes == null) {
        continue;
      }

      if (Notification.permission === "default") {
        void Notification.requestPermission();
      }

      if (Notification.permission === "granted") {
        const options: NotificationOptions & { vibrate?: number[] } = {
          body: t("desktopReminderBody", {
            section: slot.section.name,
            className: slot.section.class.name,
            minutes: startsInMinutes,
          }),
          tag: reminderKey,
          silent: false,
          requireInteraction: true,
          vibrate: [200, 100, 200],
        };

        new Notification(t("desktopReminderTitle"), {
          ...options,
        });
      }

      playReminderSound();
      vibrateReminderPattern();
      // Show dialog for joining the section (deferred to avoid React warning)
      setTimeout(() => {
        setDialogSlot(slot);
      }, 0);

      notifiedSlotKeysRef.current.add(reminderKey);
      persistedKeys.add(reminderKey);
    }
    writeStoredReminderKeys(persistedKeys);
  }, [nowContext, role, slots, supportsReminderRole, t]);

  return (
    <AlertDialog
      open={dialogSlot !== null}
      onOpenChange={(open) => !open && setDialogSlot(null)}
    >
      <AlertDialogContent className="sm:max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <ClockIcon className="h-5 w-5" />
            Class Reminder
          </AlertDialogTitle>
          <AlertDialogDescription>
            {dialogSlot &&
              nowContext &&
              (() => {
                const startsInMinutes = getTimetableSlotStartsInMinutes(
                  dialogSlot,
                  nowContext,
                );
                if (startsInMinutes == null) {
                  return (
                    <>
                      Your class <strong>{dialogSlot.section.name}</strong> from{" "}
                      <strong>{dialogSlot.section.class.name}</strong> is
                      starting soon!
                      {dialogSlot.section.meetingLink &&
                        " You can join the meeting below."}
                    </>
                  );
                }

                const message =
                  startsInMinutes === 0
                    ? "is starting now!"
                    : startsInMinutes > 0
                      ? `is starting soon!`
                      : `started ${Math.abs(startsInMinutes)} minute${Math.abs(startsInMinutes) !== 1 ? "s" : ""} ago!`;

                return (
                  <>
                    Your class <strong>{dialogSlot.section.name}</strong> from{" "}
                    <strong>{dialogSlot.section.class.name}</strong> {message}
                    {dialogSlot.section.meetingLink &&
                      " You can join the meeting below."}
                  </>
                );
              })()}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <div className="flex flex-col gap-4">
          {dialogSlot &&
            nowContext &&
            (() => {
              const startsInMinutes = getTimetableSlotStartsInMinutes(
                dialogSlot,
                nowContext,
              );
              return (
                <div className="text-sm text-muted-foreground">
                  <p>
                    {startsInMinutes == null
                      ? "Status: Starting soon"
                      : startsInMinutes === 0
                        ? "Status: Starting now"
                        : startsInMinutes > 0
                          ? `Starts in: ${startsInMinutes} minutes`
                          : `Started ${Math.abs(startsInMinutes)} minute${Math.abs(startsInMinutes) !== 1 ? "s" : ""} ago`}
                  </p>
                  <p>Room: {dialogSlot.room || "Not specified"}</p>
                  {role === UserRole.STUDENT ? (
                    <p>
                      Instructor(s): {dialogSlot.staff?.name || "Not specified"}
                    </p>
                  ) : null}
                </div>
              );
            })()}
        </div>
        <AlertDialogFooter className="flex-col sm:flex-row gap-2">
          {dialogSlot?.section.meetingLink ? (
            <AlertDialogAction asChild className="flex-1">
              <a
                href={dialogSlot.section.meetingLink}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-2 py-2"
              >
                <ExternalLinkIcon className="h-4 w-4" />
                Join Meeting
              </a>
            </AlertDialogAction>
          ) : (
            <AlertDialogAction
              onClick={() => setDialogSlot(null)}
              className="flex-1 py-2"
            >
              Got it
            </AlertDialogAction>
          )}
          <AlertDialogCancel className="flex-1 py-2" variant={"destructive"}>
            Dismiss
          </AlertDialogCancel>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
