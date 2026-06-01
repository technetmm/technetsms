"use client";

import { DayOfWeek, Gender, UserRole } from "@/app/generated/prisma/enums";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { useLocale, useTranslations } from "next-intl";
import { useTimetableNowContext } from "@/hooks/use-timetable-now-context";
import { TimetableSlotCard } from "./timetable-slot-card";
import {
  convertTimetableSlotToTimeZone,
  formatCalendarDate,
  formatTimetableTime,
  formatTimetableTimeRange,
} from "@/lib/formatter";
import { useSession } from "next-auth/react";
import { useCallback, useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuTrigger,
} from "@/components/ui/context-menu";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  cancelTimetableClassForDateAsTeacher,
  createReplacementClassAsTeacher,
  deleteReplacementClassAsTeacher,
  undoCancelTimetableClassForDateAsTeacher,
  updateReplacementClassAsTeacher,
} from "@/app/(teacher)/teacher/actions";
import { useRouter } from "next/navigation";
import { nextDateForDay } from "@/lib/timetable-highlight";
import { APP_TIME_ZONE } from "@/lib/app-time";

export type TimetableSlot = {
  id: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  room: string | null;
  section: {
    id: string;
    name: string;
    meetingLink?: string | null;
    class: { name: string };
    enrollments: {
      student: {
        id: string;
        name: string;
        gender: Gender;
      };
    }[];
    staffMappings: { staff: { name: string; gender: Gender } }[];
  };
  staff?: {
    name: string;
    gender: Gender;
  };
  isCancelled?: boolean;
  isReplacement?: boolean;
  replacementClassId?: string;
  originalDate?: string;
  replacementDate?: string;
  timetableId?: string;
  remark?: string | null;
  hasPendingRequest?: boolean;
};

type BoardTimetableSlot = TimetableSlot & {
  displayDayOfWeek: DayOfWeek;
  displayStartTime: string;
  displayEndTime: string;
};

const DAYS: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const dayToJsIndex: Record<DayOfWeek, number> = {
  SUN: 0,
  MON: 1,
  TUE: 2,
  WED: 3,
  THU: 4,
  FRI: 5,
  SAT: 6,
};

const isDateMatchingDay = (date: string, dayOfWeek: DayOfWeek) => {
  const parsed = new Date(`${date}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return false;
  return parsed.getDay() === dayToJsIndex[dayOfWeek];
};

// Generate time slots dynamically based on timetable data
const generateTimeSlots = (slots: BoardTimetableSlot[]) => {
  if (slots.length === 0) return [];

  // Get all unique start times from timetable slots
  const startTimes = slots.map((slot) => slot.displayStartTime);
  return Array.from(new Set(startTimes)).sort();
};

export function TimetableGrid({
  slots,
  timeZone,
  viewFullTimetableHref = "/teacher/timetable",
  viewBy = "teacher",
}: {
  slots: TimetableSlot[];
  timeZone?: string;
  viewFullTimetableHref?: string | null;
  viewBy?: "admin" | "teacher" | "student";
}) {
  const t = useTranslations("TeacherSite.dashboard.timetable");
  const boardT = useTranslations("SchoolEntities.timetable.board");
  const locale = useLocale();
  const router = useRouter();
  const { data: session } = useSession();
  const isTeacher = session?.user.role === UserRole.TEACHER;
  const [pending, startTransition] = useTransition();
  const [slotToCancel, setSlotToCancel] = useState<TimetableSlot | null>(null);
  const [slotToUncancel, setSlotToUncancel] = useState<TimetableSlot | null>(
    null,
  );
  const [cancelDate, setCancelDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [uncancelDate, setUncancelDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [cancelReason, setCancelReason] = useState("");
  const [slotToReplace, setSlotToReplace] = useState<TimetableSlot | null>(
    null,
  );
  const [slotToViewReplacement, setSlotToViewReplacement] =
    useState<TimetableSlot | null>(null);
  const [slotToDeleteReplacement, setSlotToDeleteReplacement] =
    useState<TimetableSlot | null>(null);
  const [replacementDate, setReplacementDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [replacementOriginalDate, setReplacementOriginalDate] = useState(
    new Date().toISOString().slice(0, 10),
  );
  const [replacementStartTime, setReplacementStartTime] = useState("09:00");
  const [replacementEndTime, setReplacementEndTime] = useState("10:00");
  const [replacementRoom, setReplacementRoom] = useState("");
  const [replacementRemark, setReplacementRemark] = useState("");

  const dayLabel = (day: DayOfWeek) => {
    const key = day.toLowerCase() as
      | "mon"
      | "tue"
      | "wed"
      | "thu"
      | "fri"
      | "sat"
      | "sun";
    return boardT(`days.${key}`);
  };

  const replacementDateLabel = (slot: TimetableSlot) =>
    slot.replacementDate
      ? formatCalendarDate(
          `${slot.replacementDate}T00:00:00`,
          locale,
          timeZone,
          { month: "2-digit", day: "2-digit", year: "numeric" },
        )
      : null;

  const originalDateLabel = (slot: TimetableSlot) =>
    slot.originalDate
      ? formatCalendarDate(`${slot.originalDate}T00:00:00`, locale, timeZone, {
          month: "2-digit",
          day: "2-digit",
          year: "numeric",
        })
      : "-";

  const teacherLabel = (slot: TimetableSlot) =>
    slot.staff?.name ??
    slot.section.staffMappings[0]?.staff.name ??
    "Assigned teacher";

  const displaySlotForUser = useCallback(
    (slot: TimetableSlot) =>
      timeZone && timeZone !== APP_TIME_ZONE
        ? convertTimetableSlotToTimeZone(slot, APP_TIME_ZONE, timeZone)
        : slot,
    [timeZone],
  );

  const boardSlots = useMemo<BoardTimetableSlot[]>(
    () =>
      slots.map((slot) => {
        const displaySlot = displaySlotForUser(slot);
        return {
          ...slot,
          displayDayOfWeek: displaySlot.dayOfWeek,
          displayStartTime: displaySlot.startTime,
          displayEndTime: displaySlot.endTime,
        };
      }),
    [displaySlotForUser, slots],
  );

  // Generate dynamic time slots based on actual timetable data
  const timeSlots = generateTimeSlots(boardSlots);

  // Group slots by day and sort by time
  const byDay = useMemo(
    () =>
      new Map<DayOfWeek, BoardTimetableSlot[]>(
        DAYS.map((day) => [
          day,
          boardSlots
            .filter((slot) => slot.displayDayOfWeek === day)
            .sort((a, b) =>
              a.displayStartTime.localeCompare(b.displayStartTime),
            ),
        ]),
      ),
    [boardSlots],
  );
  const nowContext = useTimetableNowContext(timeZone);

  // Function to get slots for a specific time slot
  const getSlotsForTimeSlot = (day: DayOfWeek, timeSlot: string) => {
    const daySlots = byDay.get(day) || [];
    return daySlots.filter((slot) => slot.displayStartTime === timeSlot);
  };

  const openCancelDialog = (slot: TimetableSlot) => {
    setSlotToCancel(slot);
    setCancelDate(nextDateForDay(slot.dayOfWeek, timeZone));
    setCancelReason("");
  };

  const openUncancelDialog = (slot: TimetableSlot) => {
    setSlotToUncancel(slot);
    setUncancelDate(nextDateForDay(slot.dayOfWeek, timeZone));
  };

  const onCancelSlot = () => {
    if (!slotToCancel) return;
    if (!cancelDate) {
      toast.error("Please select a cancel date.");
      return;
    }
    if (!isDateMatchingDay(cancelDate, slotToCancel.dayOfWeek)) {
      toast.error(`Please choose a ${dayLabel(slotToCancel.dayOfWeek)} date.`);
      return;
    }

    const target = slotToCancel;
    startTransition(async () => {
      const result = await cancelTimetableClassForDateAsTeacher({
        timetableId: target.id,
        cancelDate,
        reason: cancelReason.trim() || undefined,
      });

      if (result.status === "error") {
        toast.error(result.message ?? "Unable to cancel class.");
        return;
      }

      setSlotToCancel(null);
      setCancelReason("");
      toast.success(result.message ?? "Class cancelled.");
      router.refresh();
    });
  };

  const onUncancelSlot = () => {
    if (!slotToUncancel) return;
    if (!uncancelDate) {
      toast.error("Please select an uncancel date.");
      return;
    }
    if (!isDateMatchingDay(uncancelDate, slotToUncancel.dayOfWeek)) {
      toast.error(
        `Please choose a ${dayLabel(slotToUncancel.dayOfWeek)} date.`,
      );
      return;
    }

    const target = slotToUncancel;
    startTransition(async () => {
      const result = await undoCancelTimetableClassForDateAsTeacher({
        timetableId: target.id,
        cancelDate: uncancelDate,
      });

      if (result.status === "error") {
        toast.error(result.message ?? "Unable to undo class cancellation.");
        return;
      }

      setSlotToUncancel(null);
      toast.success(result.message ?? "Class cancellation removed.");
      router.refresh();
    });
  };

  const onSaveReplacement = () => {
    if (!slotToReplace || !slotToReplace.timetableId) return;
    const timetableId = slotToReplace.timetableId;
    startTransition(async () => {
      const payload = {
        timetableId,
        originalDate: replacementOriginalDate,
        replacementDate,
        startTime: replacementStartTime,
        endTime: replacementEndTime,
        room: replacementRoom || undefined,
        remark: replacementRemark || undefined,
      };
      const result =
        slotToReplace.isReplacement && slotToReplace.replacementClassId
          ? await updateReplacementClassAsTeacher({
              id: slotToReplace.replacementClassId,
              ...payload,
            })
          : await createReplacementClassAsTeacher(payload);

      if (result.status === "error") {
        toast.error(result.message ?? "Unable to save replacement class.");
        return;
      }

      setSlotToReplace(null);
      setReplacementRoom("");
      setReplacementRemark("");
      toast.success(result.message ?? "Replacement class saved.");
      router.refresh();
    });
  };

  const onDeleteReplacement = () => {
    if (!slotToDeleteReplacement?.replacementClassId) return;
    startTransition(async () => {
      const result = await deleteReplacementClassAsTeacher(
        slotToDeleteReplacement.replacementClassId!,
      );
      if (result.status === "error") {
        toast.error(result.message ?? "Unable to remove replacement class.");
        return;
      }
      setSlotToDeleteReplacement(null);
      toast.success(result.message ?? "Replacement class removed.");
      router.refresh();
    });
  };

  const openEditReplacementDialog = (slot: TimetableSlot) => {
    if (!slot.replacementClassId) return;
    setSlotToReplace(slot);
    setReplacementOriginalDate(
      slot.originalDate ?? nextDateForDay(slot.dayOfWeek, timeZone),
    );
    setReplacementDate(
      slot.replacementDate ?? nextDateForDay(slot.dayOfWeek, timeZone, 1),
    );
    setReplacementStartTime(slot.startTime);
    setReplacementEndTime(slot.endTime);
    setReplacementRoom(slot.room ?? "");
    setReplacementRemark(slot.remark ?? "");
  };

  return (
    <>
      <div
        id="timetable-grid"
        className="overflow-hidden rounded-lg border bg-background shadow-sm"
      >
        <div className="flex items-center justify-between gap-4 border-b bg-muted/30 px-4 py-3">
          <div>
            <h3 className="text-sm font-medium">{t("title")}</h3>
            <p className="text-xs text-muted-foreground">{t("description")}</p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <Badge variant="outline" className="text-[11px]">
              {boardT("activeDay", {
                day: dayLabel(nowContext?.dayOfWeek ?? "MON"),
              })}
            </Badge>
            {viewFullTimetableHref ? (
              <div className="flex gap-2">
                <Button asChild variant="outline" size="sm">
                  <Link href={viewFullTimetableHref}>
                    {t("viewFullTimetable")}
                  </Link>
                </Button>
              </div>
            ) : null}
          </div>
        </div>
        <div className="p-4">
          {slots.length === 0 ? (
            <p className="rounded-md border border-dashed bg-background/60 p-6 text-center text-sm text-muted-foreground">
              {t("empty")}
            </p>
          ) : (
            <>
              <div className="space-y-3 md:hidden">
                {DAYS.map((day) => {
                  const daySlots = byDay.get(day) ?? [];
                  const isActiveDay = nowContext?.dayOfWeek === day;
                  if (daySlots.length === 0) return null;

                  return (
                    <section
                      key={day}
                      className={cn(
                        "rounded-md border bg-muted/20 p-3 shadow-sm",
                        isActiveDay &&
                          "border-emerald-300 bg-emerald-50/50 dark:border-emerald-900/70 dark:bg-emerald-950/20",
                      )}
                    >
                      <div className="mb-3 flex items-center justify-between">
                        <h4
                          className={cn(
                            "text-sm font-semibold",
                            isActiveDay
                              ? "text-foreground"
                              : "text-muted-foreground",
                          )}
                        >
                          {dayLabel(day)}
                        </h4>
                        {isActiveDay ? (
                          <span className="inline-block h-2 w-2 rounded-full bg-emerald-500" />
                        ) : null}
                      </div>
                      <div className="space-y-2">
                        {daySlots.map((slot) =>
                          isTeacher ? (
                            <ContextMenu key={slot.id}>
                              <ContextMenuTrigger asChild>
                                <div>
                                  <TimetableSlotCard
                                    slot={slot as unknown as TimetableSlot}
                                    timeZone={timeZone}
                                    viewBy={viewBy}
                                  />
                                  {slot.isReplacement ? (
                                    <Badge className="mt-1" variant="outline">
                                      Replacement
                                    </Badge>
                                  ) : null}
                                </div>
                              </ContextMenuTrigger>
                              <ContextMenuContent>
                                {slot.isReplacement ? (
                                  <>
                                    <ContextMenuItem
                                      onClick={() =>
                                        setSlotToViewReplacement(slot)
                                      }
                                    >
                                      View replacement class
                                    </ContextMenuItem>
                                    <ContextMenuItem
                                      disabled={
                                        pending || !slot.replacementClassId
                                      }
                                      onClick={() =>
                                        openEditReplacementDialog(slot)
                                      }
                                    >
                                      Edit replacement class
                                    </ContextMenuItem>
                                    <ContextMenuItem
                                      variant="destructive"
                                      disabled={pending}
                                      onClick={() =>
                                        setSlotToDeleteReplacement(slot)
                                      }
                                    >
                                      Remove replacement class
                                    </ContextMenuItem>
                                  </>
                                ) : (
                                  <ContextMenuItem
                                    disabled={pending}
                                    onClick={() => {
                                      setSlotToReplace({
                                        ...slot,
                                        timetableId: slot.id,
                                        originalDate: new Date()
                                          .toISOString()
                                          .slice(0, 10),
                                      });
                                      setReplacementOriginalDate(
                                        nextDateForDay(
                                          slot.dayOfWeek,
                                          timeZone,
                                        ),
                                      );
                                      setReplacementDate(
                                        nextDateForDay(
                                          slot.dayOfWeek,
                                          timeZone,
                                          1,
                                        ),
                                      );
                                      setReplacementStartTime(slot.startTime);
                                      setReplacementEndTime(slot.endTime);
                                      setReplacementRoom(slot.room ?? "");
                                      setReplacementRemark("");
                                    }}
                                  >
                                    Schedule replacement class
                                  </ContextMenuItem>
                                )}
                                {!slot.isReplacement ? (
                                  slot.isCancelled ? (
                                    <ContextMenuItem
                                      disabled={pending}
                                      onClick={() => openUncancelDialog(slot)}
                                    >
                                      Undo cancel class
                                    </ContextMenuItem>
                                  ) : (
                                    <ContextMenuItem
                                      disabled={pending}
                                      onClick={() => openCancelDialog(slot)}
                                    >
                                      Cancel class for date
                                    </ContextMenuItem>
                                  )
                                ) : null}
                              </ContextMenuContent>
                            </ContextMenu>
                          ) : (
                            <TimetableSlotCard
                              key={slot.id}
                              slot={slot}
                              timeZone={timeZone}
                              viewBy={viewBy}
                            />
                          ),
                        )}
                      </div>
                    </section>
                  );
                })}
              </div>

              <div className="hidden w-full overflow-x-auto md:block">
                <div className="min-w-400 rounded-md border md:min-w-200">
                  {/* Calendar Grid Header */}
                  <div className="grid grid-cols-8 border-b bg-muted/40">
                    <div className="border-r p-2 text-center text-xs font-medium text-muted-foreground">
                      Time
                    </div>
                    {DAYS.map((day) => (
                      <div
                        key={day}
                        className={cn(
                          "border-r p-2 text-center text-xs font-medium last:border-r-0",
                          nowContext?.dayOfWeek === day
                            ? "font-semibold text-foreground border-b-4 border-b-emerald-500 dark:border-b-emerald-800"
                            : "text-muted-foreground",
                        )}
                      >
                        <div>{dayLabel(day)}</div>
                      </div>
                    ))}
                  </div>

                  {/* Calendar Grid Body */}
                  <div>
                    {timeSlots.map((timeSlot) => (
                      <div
                        key={timeSlot}
                        className="grid grid-cols-8 border-b last:border-b-0"
                      >
                        {/* Time label */}
                        <div className="flex items-center justify-center border-r bg-muted/20 p-2 text-sm font-medium text-muted-foreground">
                          {formatTimetableTime(timeSlot, locale)}
                        </div>

                        {/* Day columns */}
                        {DAYS.map((day) => {
                          const slotsForTimeSlot = getSlotsForTimeSlot(
                            day,
                            timeSlot,
                          );
                          const isCurrentTime =
                            nowContext &&
                            nowContext.dayOfWeek === day &&
                            Math.floor(nowContext.nowMinutes / 60) ===
                              parseInt(timeSlot.split(":")[0]);

                          return (
                            <div
                              key={`${day}-${timeSlot}`}
                              className={cn(
                                "min-h-20 border-r p-1.5 last:border-r-0",
                                isCurrentTime &&
                                  "bg-blue-50/70 dark:bg-blue-950/20",
                              )}
                            >
                              {slotsForTimeSlot.length > 0 ? (
                                <div className="space-y-1">
                                  {slotsForTimeSlot.map((slot) =>
                                    isTeacher ? (
                                      <ContextMenu key={slot.id}>
                                        <ContextMenuTrigger asChild>
                                          <div>
                                            <TimetableSlotCard
                                              slot={slot}
                                              timeZone={timeZone}
                                              viewBy={viewBy}
                                            />
                                          </div>
                                        </ContextMenuTrigger>
                                        <ContextMenuContent>
                                          {slot.isReplacement ? (
                                            <>
                                              <ContextMenuItem
                                                onClick={() =>
                                                  setSlotToViewReplacement(slot)
                                                }
                                              >
                                                View replacement class
                                              </ContextMenuItem>
                                              <ContextMenuItem
                                                disabled={
                                                  pending ||
                                                  !slot.replacementClassId
                                                }
                                                onClick={() =>
                                                  openEditReplacementDialog(
                                                    slot,
                                                  )
                                                }
                                              >
                                                Edit replacement class
                                              </ContextMenuItem>
                                              <ContextMenuItem
                                                variant="destructive"
                                                disabled={pending}
                                                onClick={() =>
                                                  setSlotToDeleteReplacement(
                                                    slot,
                                                  )
                                                }
                                              >
                                                Remove replacement class
                                              </ContextMenuItem>
                                            </>
                                          ) : (
                                            <ContextMenuItem
                                              disabled={pending}
                                              onClick={() => {
                                                setSlotToReplace({
                                                  ...slot,
                                                  timetableId: slot.id,
                                                  originalDate: new Date()
                                                    .toISOString()
                                                    .slice(0, 10),
                                                });
                                                setReplacementOriginalDate(
                                                  nextDateForDay(
                                                    slot.dayOfWeek,
                                                    timeZone,
                                                  ),
                                                );
                                                setReplacementDate(
                                                  nextDateForDay(
                                                    slot.dayOfWeek,
                                                    timeZone,
                                                    1,
                                                  ),
                                                );
                                                setReplacementStartTime(
                                                  slot.startTime,
                                                );
                                                setReplacementEndTime(
                                                  slot.endTime,
                                                );
                                                setReplacementRoom(
                                                  slot.room ?? "",
                                                );
                                                setReplacementRemark("");
                                              }}
                                            >
                                              Schedule replacement class
                                            </ContextMenuItem>
                                          )}
                                          {!slot.isReplacement ? (
                                            slot.isCancelled ? (
                                              <ContextMenuItem
                                                disabled={pending}
                                                onClick={() =>
                                                  openUncancelDialog(slot)
                                                }
                                              >
                                                Undo cancel class
                                              </ContextMenuItem>
                                            ) : (
                                              <ContextMenuItem
                                                variant="destructive"
                                                disabled={pending}
                                                onClick={() =>
                                                  openCancelDialog(slot)
                                                }
                                              >
                                                Cancel class
                                              </ContextMenuItem>
                                            )
                                          ) : null}
                                        </ContextMenuContent>
                                      </ContextMenu>
                                    ) : (
                                      <TimetableSlotCard
                                        key={slot.id}
                                        slot={slot as unknown as TimetableSlot}
                                        timeZone={timeZone}
                                        viewBy={viewBy}
                                      />
                                    ),
                                  )}
                                </div>
                              ) : (
                                <div className="flex h-full items-center justify-center">
                                  <div className="h-px w-full bg-gray-200 dark:bg-gray-700" />
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </>
          )}
        </div>
      </div>

      <Dialog
        open={slotToViewReplacement != null}
        onOpenChange={(open) => {
          if (!open) setSlotToViewReplacement(null);
        }}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Replacement class</DialogTitle>
            <DialogDescription>
              View the scheduled replacement class details.
            </DialogDescription>
          </DialogHeader>
          {slotToViewReplacement ? (
            <div className="space-y-4">
              <div className="rounded-md border bg-muted/20 p-3">
                <div className="font-medium">
                  {slotToViewReplacement.section.name}
                </div>
                <div className="text-xs text-muted-foreground">
                  {slotToViewReplacement.section.class.name}
                </div>
              </div>
              <div className="grid gap-3 text-sm sm:grid-cols-2">
                <div>
                  <div className="text-xs text-muted-foreground">
                    Original date
                  </div>
                  <div className="font-medium">
                    {originalDateLabel(slotToViewReplacement)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">
                    Replacement date
                  </div>
                  <div className="font-medium">
                    {replacementDateLabel(slotToViewReplacement) ?? "-"}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Time</div>
                  <div className="font-medium">
                    {(() => {
                      const displaySlot =
                        displaySlotForUser(slotToViewReplacement);
                      return formatTimetableTimeRange(
                        displaySlot.startTime,
                        displaySlot.endTime,
                        locale,
                      );
                    })()}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Teacher</div>
                  <div className="font-medium">
                    {teacherLabel(slotToViewReplacement)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Room</div>
                  <div className="font-medium">
                    {slotToViewReplacement.room || "-"}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-muted-foreground">Status</div>
                  <Badge variant="default">Replacement</Badge>
                </div>
              </div>
              <div>
                <div className="text-xs text-muted-foreground">Remark</div>
                <div className="mt-1 rounded-md border bg-background p-3 text-sm">
                  {slotToViewReplacement.remark || "-"}
                </div>
              </div>
            </div>
          ) : null}
          <DialogFooter showCloseButton />
        </DialogContent>
      </Dialog>

      <AlertDialog
        open={slotToCancel != null}
        onOpenChange={(open) => {
          if (pending) return;
          if (!open) setSlotToCancel(null);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Cancel class for date</AlertDialogTitle>
            <AlertDialogDescription>
              This cancels only one class occurrence and sends notifications to
              teacher, students, and school admins.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3">
            <div className="text-xs text-muted-foreground">
              {slotToCancel
                ? `${slotToCancel.section.class.name} / ${slotToCancel.section.name} (${slotToCancel.startTime}-${slotToCancel.endTime})`
                : ""}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Cancel date
              </label>
              <Input
                type="date"
                value={cancelDate}
                onChange={(event) => {
                  const value = event.target.value;
                  if (
                    slotToCancel &&
                    value &&
                    !isDateMatchingDay(value, slotToCancel.dayOfWeek)
                  ) {
                    toast.error(
                      `Please choose a ${dayLabel(slotToCancel.dayOfWeek)} date.`,
                    );
                    return;
                  }
                  setCancelDate(value);
                }}
                disabled={pending}
                min={cancelDate}
                step={7}
              />
              {slotToCancel ? (
                <p className="text-[11px] text-muted-foreground">
                  You can only select {dayLabel(slotToCancel.dayOfWeek)} dates
                  for this class.
                </p>
              ) : null}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Reason (optional)
              </label>
              <Textarea
                value={cancelReason}
                className="w-full max-h-50"
                rows={3}
                maxLength={500}
                onChange={(event) => setCancelReason(event.target.value)}
                placeholder="Teacher is on leave"
                disabled={pending}
              />
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                onCancelSlot();
              }}
            >
              {pending ? "Cancelling..." : "Confirm cancel"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={slotToUncancel != null}
        onOpenChange={(open) => {
          if (pending) return;
          if (!open) setSlotToUncancel(null);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Undo cancel class for date</AlertDialogTitle>
            <AlertDialogDescription>
              This will remove the cancellation and the class will be scheduled
              as normal. Notifications will be sent to teacher, students, and
              school admins.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3">
            <div className="text-xs text-muted-foreground">
              {slotToUncancel
                ? `${slotToUncancel.section.class.name} / ${slotToUncancel.section.name} (${slotToUncancel.startTime}-${slotToUncancel.endTime})`
                : ""}
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Uncancel date
              </label>
              <Input
                type="date"
                value={uncancelDate}
                onChange={(event) => {
                  const value = event.target.value;
                  if (
                    slotToUncancel &&
                    value &&
                    !isDateMatchingDay(value, slotToUncancel.dayOfWeek)
                  ) {
                    toast.error(
                      `Please choose a ${dayLabel(slotToUncancel.dayOfWeek)} date.`,
                    );
                    return;
                  }
                  setUncancelDate(value);
                }}
                disabled={pending}
                min={uncancelDate}
                step={7}
              />
              {slotToUncancel ? (
                <p className="text-[11px] text-muted-foreground">
                  You can only select {dayLabel(slotToUncancel.dayOfWeek)} dates
                  for this class.
                </p>
              ) : null}
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                onUncancelSlot();
              }}
            >
              {pending ? "Removing..." : "Confirm uncancel"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={slotToReplace != null}
        onOpenChange={(open) => {
          if (pending) return;
          if (!open) setSlotToReplace(null);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>
              {slotToReplace?.isReplacement
                ? "Edit replacement class"
                : "Schedule replacement class"}
            </AlertDialogTitle>
            <AlertDialogDescription>
              {slotToReplace?.isReplacement
                ? "Update this temporary replacement class."
                : "Create a temporary replacement class for this timetable slot."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-3">
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Original class date
              </label>
              <Input
                type="date"
                value={replacementOriginalDate}
                onChange={(e) => setReplacementOriginalDate(e.target.value)}
                disabled={pending}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Replacement date
              </label>
              <Input
                type="date"
                value={replacementDate}
                onChange={(e) => setReplacementDate(e.target.value)}
                disabled={pending}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  Start time
                </label>
                <Input
                  type="time"
                  value={replacementStartTime}
                  onChange={(e) => setReplacementStartTime(e.target.value)}
                  disabled={pending}
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs font-medium text-muted-foreground">
                  End time
                </label>
                <Input
                  type="time"
                  value={replacementEndTime}
                  onChange={(e) => setReplacementEndTime(e.target.value)}
                  disabled={pending}
                />
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Room (optional)
              </label>
              <Input
                placeholder="Room"
                value={replacementRoom}
                onChange={(e) => setReplacementRoom(e.target.value)}
                disabled={pending}
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs font-medium text-muted-foreground">
                Remark (optional)
              </label>
              <Textarea
                placeholder="Remark"
                value={replacementRemark}
                onChange={(e) => setReplacementRemark(e.target.value)}
                disabled={pending}
              />
            </div>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                onSaveReplacement();
              }}
            >
              {pending
                ? "Saving..."
                : slotToReplace?.isReplacement
                  ? "Update"
                  : "Schedule"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog
        open={slotToDeleteReplacement != null}
        onOpenChange={(open) => {
          if (pending) return;
          if (!open) setSlotToDeleteReplacement(null);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove replacement class</AlertDialogTitle>
            <AlertDialogDescription>
              This removes the temporary replacement class from timetable.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              type="button"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                onDeleteReplacement();
              }}
            >
              {pending ? "Removing..." : "Remove"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
