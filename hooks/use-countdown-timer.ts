"use client";

import { useEffect, useState } from "react";
import { useTimetableNowContext } from "@/hooks/use-timetable-now-context";
import type { DayOfWeek } from "@/app/generated/prisma/enums";

type TimetableSlotLike = {
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
};

export function useCountdownTimer(
  slot: TimetableSlotLike | null,
  timeZone?: string,
) {
  const nowContext = useTimetableNowContext(timeZone);
  const [startsIn, setStartsIn] = useState<string | null>(null);
  const [remaining, setRemaining] = useState<string | null>(null);

  useEffect(() => {
    if (!slot || !nowContext) {
      setTimeout(() => {
        setStartsIn(null);
        setRemaining(null);
      }, 0);
      return;
    }

    const updateTimes = () => {
      if (!slot || !nowContext) return;

      // Get current time with seconds
      const now = new Date();
      const currentHour = now.getHours();
      const currentMinute = now.getMinutes();
      const currentSeconds = now.getSeconds();

      // Calculate minutes until start
      const startHour = parseInt(slot.startTime.split(":")[0]);
      const startMinute = parseInt(slot.startTime.split(":")[1]);
      const endHour = parseInt(slot.endTime.split(":")[0]);
      const endMinute = parseInt(slot.endTime.split(":")[1]);

      // Convert times to total seconds
      const nowTotalSeconds =
        currentHour * 3600 + currentMinute * 60 + currentSeconds;
      const startTotalSeconds = startHour * 3600 + startMinute * 60;
      const endTotalSeconds = endHour * 3600 + endMinute * 60;

      // Check if it's today
      if (nowContext.dayOfWeek !== slot.dayOfWeek) {
        setTimeout(() => {
          setStartsIn(null);
          setRemaining(null);
        }, 0);
        return;
      }

      // Format time as mm:ss
      const formatTime = (totalSeconds: number) => {
        const minutes = Math.floor(totalSeconds / 60);
        const seconds = totalSeconds % 60;
        return `${minutes.toString().padStart(2, "0")}:${seconds.toString().padStart(2, "0")}`;
      };

      // Calculate starts in time - show starting from 30 minutes before start time
      const startsInSeconds = startTotalSeconds - nowTotalSeconds;
      const newStartsIn =
        nowTotalSeconds < startTotalSeconds && startsInSeconds <= 1800 // 30 minutes = 1800 seconds
          ? formatTime(startsInSeconds)
          : null;

      // Calculate remaining time - show countdown for 15 minutes before class ends
      const remainingSeconds = endTotalSeconds - nowTotalSeconds;
      const newRemaining =
        nowTotalSeconds >= startTotalSeconds &&
        nowTotalSeconds < endTotalSeconds &&
        remainingSeconds <= 900 // 15 minutes = 900 seconds
          ? formatTime(remainingSeconds)
          : null;

      setTimeout(() => {
        setStartsIn(newStartsIn);
        setRemaining(newRemaining);
      }, 0);
    };

    // Update immediately
    updateTimes();

    // Update every second for precise countdown
    const interval = setInterval(updateTimes, 1000);

    return () => clearInterval(interval);
  }, [slot, nowContext]);

  return { startsIn, remaining };
}
