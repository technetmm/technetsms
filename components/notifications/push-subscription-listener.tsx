"use client";

import { useEffect } from "react";

import { getFirebaseClient } from "@/lib/push/firebase-client";
import { getToken, onMessage } from "firebase/messaging";

const PUSH_ENABLED_ROLES = new Set([
  "SUPER_ADMIN",
  "SCHOOL_SUPER_ADMIN",
  "SCHOOL_ADMIN",
  "TEACHER",
  "STUDENT",
]);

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

export function PushSubscriptionListener({ role }: { role: string }) {
  useEffect(() => {
    if (!PUSH_ENABLED_ROLES.has(role)) {
      return;
    }

    if (
      typeof window === "undefined" ||
      !("serviceWorker" in navigator) ||
      !("Notification" in window)
    ) {
      return;
    }

    const messaging = getFirebaseClient();

    const setupPushSubscription = async () => {
      try {
        if (!messaging) return;

        const permission = await Notification.requestPermission();
        if (permission !== "granted") {
          return;
        }

        const firebaseConfig = {
          apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
          authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
          projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
          storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
          messagingSenderId:
            process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
          appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
        };
        const configParam = encodeURIComponent(JSON.stringify(firebaseConfig));

        const registration = await navigator.serviceWorker.register(
          `/firebase-messaging-sw.js?firebaseConfig=${configParam}`,
        );

        const token = await getToken(messaging, {
          vapidKey: process.env.NEXT_PUBLIC_FIREBASE_VAPID_KEY,
          serviceWorkerRegistration: registration,
        });

        if (token) {
          await fetch("/api/push/subscription", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ token }),
          });
        }
      } catch (error) {
        console.error("FCM token registration failed:", error);
      }
    };

    const unsubscribeOnMessage = messaging
      ? onMessage(messaging, (payload) => {
          const data = payload.data as
            | { type?: string; title?: string; body?: string }
            | undefined;

          if (data?.type === "teacher-timetable-reminder") {
            playReminderSound();
            vibrateReminderPattern();
          }

          window.dispatchEvent(
            new CustomEvent("sms:push-notification", {
              detail: {
                payloadType: data?.type ?? "generic-push",
                title: payload.notification?.title ?? data?.title ?? "",
                body: payload.notification?.body ?? data?.body ?? "",
              },
            }),
          );
        })
      : () => {};

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        void setupPushSubscription();
      }
    };

    void setupPushSubscription();
    window.addEventListener("focus", onVisibilityOrFocus);
    document.addEventListener("visibilitychange", onVisibilityOrFocus);

    return () => {
      unsubscribeOnMessage();
      window.removeEventListener("focus", onVisibilityOrFocus);
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
    };
  }, [role]);

  return null;
}
