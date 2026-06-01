"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Gender, type DayOfWeek } from "@/app/generated/prisma/enums";
import {
  cancelTimetableClassForDate,
  createReplacementClassAsAdmin,
  deleteReplacementClassAsAdmin,
  deleteTimetableSlotById,
  duplicateTimetableSlot,
  moveTimetableSlot,
  undoCancelTimetableClassForDate,
  updateReplacementClassAsAdmin,
} from "@/app/(school)/school/timetable/actions";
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
import { Badge } from "@/components/ui/badge";
import {
  ContextMenu,
  ContextMenuContent,
  ContextMenuItem,
  ContextMenuLabel,
  ContextMenuSeparator,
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
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  convertTimetableSlotToTimeZone,
  formatCalendarDate,
  formatTimetableTime,
  formatTimetableTimeRange,
  formatTimetableTimeWithTimeZone,
  teacherNameFormatter,
} from "@/lib/formatter";
import {
  getTimetableSlotBackgroundClass,
  getTimetableSlotState,
  nextDateForDay,
} from "@/lib/timetable-highlight";
import { cn } from "@/lib/utils";
import { useLocale, useTranslations } from "next-intl";
import { useTimetableNowContext } from "@/hooks/use-timetable-now-context";

export type Slot = {
  id: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  staff: { id: string; name: string; gender: Gender };
  section: {
    id: string;
    name: string;
    class: { id: string; name: string };
    enrollments: {
      student: {
        id: string;
        name: string;
        gender: Gender;
      };
    }[];
  };
  isCancelled?: boolean;
  isReplacement?: boolean;
  replacementClassId?: string;
  timetableId?: string;
  originalDate?: string;
  replacementDate?: string;
  room?: string | null;
  remark?: string | null;
};

type BoardSlot = Slot & {
  displayDayOfWeek: DayOfWeek;
  displayStartTime: string;
  displayEndTime: string;
};

const days: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];
const todayInputDate = () => new Date().toISOString().slice(0, 10);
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

const generateTimeSlots = (slots: BoardSlot[]) => {
  if (slots.length === 0) return [];
  return Array.from(new Set(slots.map((slot) => slot.displayStartTime))).sort();
};

export function DragDropWeekTimetable({
  slots,
  returnTo = "/school/timetable",
  timeZone,
  sourceTimeZone,
}: {
  slots: Slot[];
  returnTo?: string;
  timeZone?: string;
  sourceTimeZone: string;
}) {
  const t = useTranslations("SchoolEntities.timetable.board");
  const locale = useLocale();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [copiedSlotId, setCopiedSlotId] = useState<string | null>(null);
  const [slotToDelete, setSlotToDelete] = useState<Slot | null>(null);
  const [slotToCancel, setSlotToCancel] = useState<Slot | null>(null);
  const [slotToUncancel, setSlotToUncancel] = useState<Slot | null>(null);
  const [cancelDate, setCancelDate] = useState(todayInputDate());
  const [uncancelDate, setUncancelDate] = useState(todayInputDate());
  const [cancelReason, setCancelReason] = useState("");
  const [slotToReplace, setSlotToReplace] = useState<Slot | null>(null);
  const [slotToViewReplacement, setSlotToViewReplacement] =
    useState<Slot | null>(null);
  const [slotToDeleteReplacement, setSlotToDeleteReplacement] =
    useState<Slot | null>(null);
  const [replacementDate, setReplacementDate] = useState(todayInputDate());
  const [replacementOriginalDate, setReplacementOriginalDate] =
    useState(todayInputDate());
  const [replacementStartTime, setReplacementStartTime] = useState("09:00");
  const [replacementEndTime, setReplacementEndTime] = useState("10:00");
  const [replacementRoom, setReplacementRoom] = useState("");
  const [replacementRemark, setReplacementRemark] = useState("");
  const nowContext = useTimetableNowContext(timeZone);

  const dayLabel = (day: DayOfWeek) => {
    const key = day.toLowerCase() as
      | "mon"
      | "tue"
      | "wed"
      | "thu"
      | "fri"
      | "sat"
      | "sun";
    return t(`days.${key}`);
  };

  const displaySlotForUser = useCallback(
    (slot: Slot) =>
      timeZone && timeZone !== sourceTimeZone
        ? convertTimetableSlotToTimeZone(slot, sourceTimeZone, timeZone)
        : slot,
    [sourceTimeZone, timeZone],
  );

  const boardSlots = useMemo<BoardSlot[]>(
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

  const displaySlotForBoard = (slot: BoardSlot) => ({
    dayOfWeek: slot.displayDayOfWeek,
    startTime: slot.displayStartTime,
    endTime: slot.displayEndTime,
  });

  const timeSlots = generateTimeSlots(boardSlots);

  const byDay = useMemo(() => {
    const map = new Map<DayOfWeek, BoardSlot[]>();
    for (const day of days) map.set(day, []);
    for (const slot of boardSlots) map.get(slot.displayDayOfWeek)?.push(slot);
    for (const day of days) {
      map
        .get(day)
        ?.sort((a, b) => a.displayStartTime.localeCompare(b.displayStartTime));
    }
    return map;
  }, [boardSlots]);

  const getSlotsForTimeSlot = (day: DayOfWeek, timeSlot: string) =>
    (byDay.get(day) || []).filter(
      (slot) => slot.displayStartTime === timeSlot,
    );

  const replacementDateLabel = (slot: Slot) =>
    slot.replacementDate
      ? formatCalendarDate(
          `${slot.replacementDate}T00:00:00`,
          locale,
          timeZone,
          { month: "2-digit", day: "2-digit", year: "numeric" },
        )
      : null;

  const originalDateLabel = (slot: Slot) =>
    slot.originalDate
      ? formatCalendarDate(`${slot.originalDate}T00:00:00`, locale, timeZone, {
          month: "2-digit",
          day: "2-digit",
          year: "numeric",
        })
      : "-";

  const onDropTimeSlot = (dayOfWeek: DayOfWeek, slotId: string) => {
    startTransition(async () => {
      const result = await moveTimetableSlot(slotId, dayOfWeek);
      if (result.status === "error") {
        toast.error(result.message ?? t("messages.unableToMove"));
        return;
      }
      toast.success(t("messages.updated"));
      router.refresh();
    });
  };

  const onPasteDay = (day: DayOfWeek) => {
    if (!copiedSlotId) {
      toast.error(t("messages.copyFirst"));
      return;
    }

    startTransition(async () => {
      const result = await duplicateTimetableSlot(copiedSlotId, day);
      if (result.status === "error") {
        toast.error(result.message ?? t("messages.unableToPaste"));
        return;
      }
      toast.success(t("messages.pastedTo", { day: dayLabel(day) }));
      router.refresh();
    });
  };

  const onDeleteSlot = () => {
    if (!slotToDelete) return;

    const target = slotToDelete;
    startTransition(async () => {
      const result = await deleteTimetableSlotById(target.id);
      if (result.status === "error") {
        toast.error(result.message ?? t("messages.unableToDelete"));
        return;
      }
      if (copiedSlotId === target.id) {
        setCopiedSlotId(null);
      }
      setSlotToDelete(null);
      toast.success(t("messages.deleted"));
      router.refresh();
    });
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
      const result = await cancelTimetableClassForDate({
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

  const openCancelDialog = (slot: Slot) => {
    setSlotToCancel(slot);
    setCancelDate(nextDateForDay(slot.dayOfWeek, timeZone));
    setCancelReason("");
  };

  const openUncancelDialog = (slot: Slot) => {
    setSlotToUncancel(slot);
    setUncancelDate(nextDateForDay(slot.dayOfWeek, timeZone));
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
      const result = await undoCancelTimetableClassForDate({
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
    if (!slotToReplace) return;
    const timetableId = slotToReplace.timetableId ?? slotToReplace.id;
    const isEditing = slotToReplace.isReplacement;
    const replacementClassId = slotToReplace.replacementClassId;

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
        isEditing && replacementClassId
          ? await updateReplacementClassAsAdmin({
              id: replacementClassId,
              ...payload,
            })
          : await createReplacementClassAsAdmin(payload);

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
      const result = await deleteReplacementClassAsAdmin(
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

  const openEditReplacementDialog = (slot: Slot) => {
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

  const slotClassName = (
    slot: Slot,
    displaySlot: Pick<Slot, "dayOfWeek" | "startTime" | "endTime">,
  ) =>
    cn(
      "group cursor-grab rounded-md border bg-background p-2.5 text-xs shadow-sm transition-all hover:-translate-y-0.5 hover:border-primary/60 hover:shadow-md hover:ring-1 hover:ring-primary/30 active:cursor-grabbing",
      getTimetableSlotBackgroundClass(
        nowContext ? getTimetableSlotState(displaySlot, nowContext) : "default",
      ),
      copiedSlotId === slot.id && "border-primary/60 ring-1 ring-primary/30",
      slot.isCancelled &&
        "border-red-500 hover:border-red-500 ring-red-500/20 bg-red-100/70 dark:border-red-800 dark:bg-red-950/40 hover:bg-red-100/40",
      pending && "pointer-events-none opacity-70",
    );

  return (
    <div
      id="drag-drop-timetable"
      className="overflow-hidden rounded-lg border bg-background shadow-sm"
    >
      <div className="flex items-center justify-between gap-4 border-b bg-muted/30 px-4 py-3">
        <div>
          <h3 className="text-sm font-medium">{t("title")}</h3>
          <p className="text-xs text-muted-foreground">{t("description")}</p>
        </div>
        <div className="flex flex-col items-end gap-2">
          <Badge variant="outline" className="text-[11px]">
            {t("activeDay", { day: dayLabel(nowContext?.dayOfWeek ?? "MON") })}
          </Badge>
          <p
            className={cn(
              "text-xs text-muted-foreground",
              pending && "text-primary",
            )}
          >
            {pending ? t("updating") : null}
          </p>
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
              {days.map((day) => {
                const daySlots = byDay.get(day) ?? [];
                const isActiveDay = nowContext?.dayOfWeek === day;

                return (
                  <ContextMenu key={day}>
                    <ContextMenuTrigger asChild>
                      <section
                        className={cn(
                          "rounded-md border bg-muted/20 p-3 shadow-sm",
                          isActiveDay &&
                            "border-emerald-300 bg-emerald-50/50 dark:border-emerald-900/70 dark:bg-emerald-950/20",
                        )}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault();
                          const slotId =
                            event.dataTransfer.getData("text/plain");
                          if (!slotId) return;
                          onDropTimeSlot(day, slotId);
                        }}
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

                        {daySlots.length > 0 ? (
                          <div className="space-y-2">
                            {daySlots.map((slot) => {
                              const displaySlot = displaySlotForBoard(slot);
                              return (
                                <ContextMenu key={slot.id}>
                                  <ContextMenuTrigger asChild>
                                    <div
                                      draggable={!slot.isReplacement}
                                      onDragStart={(event) => {
                                        event.dataTransfer.setData(
                                          "text/plain",
                                          slot.id,
                                        );
                                        event.dataTransfer.effectAllowed =
                                          "move";
                                      }}
                                      className={slotClassName(
                                        slot,
                                        displaySlot,
                                      )}
                                      title={`${slot.staff.name} • ${slot.section.class.name} • ${slot.section.name}`}
                                    >
                                      <div className="font-bold text-foreground">
                                        {formatTimetableTimeRange(
                                          displaySlot.startTime,
                                          displaySlot.endTime,
                                          locale,
                                        )}
                                      </div>
                                      <div className="mt-1 font-medium text-foreground">
                                        {slot.section.name}
                                      </div>
                                      <div className="mt-1 text-muted-foreground font-semibold">
                                        {teacherNameFormatter(
                                          slot.staff.name,
                                          slot.staff.gender,
                                        )}
                                      </div>
                                      <div className="mt-1 text-muted-foreground font-medium">
                                        {slot.section.enrollments
                                          .map((enroll) => enroll.student.name)
                                          .join(", ")}
                                      </div>
                                      <div className="text-[11px] text-muted-foreground mt-1">
                                        {slot.section.class.name}
                                      </div>
                                      {slot.isReplacement ? (
                                        <div className="mt-2 flex flex-wrap gap-1">
                                          <Badge variant="default">
                                            Replacement
                                          </Badge>
                                          {replacementDateLabel(slot) ? (
                                            <Badge variant="outline">
                                              {replacementDateLabel(slot)}
                                            </Badge>
                                          ) : null}
                                        </div>
                                      ) : null}
                                    </div>
                                  </ContextMenuTrigger>
                                  <ContextMenuContent>
                                    <ContextMenuItem
                                      onClick={() => {
                                        setCopiedSlotId(slot.id);
                                        toast.success(t("messages.copied"));
                                      }}
                                    >
                                      {t("actions.copySlot")}
                                    </ContextMenuItem>
                                    <ContextMenuItem
                                      disabled={!copiedSlotId}
                                      onClick={() => onPasteDay(day)}
                                    >
                                      {t("actions.pasteInto", {
                                        day: dayLabel(day),
                                      })}
                                    </ContextMenuItem>
                                    <ContextMenuItem
                                      disabled={pending}
                                      onClick={() => {
                                        const params = new URLSearchParams({
                                          returnTo,
                                        });
                                        router.push(
                                          `/school/timetable/${slot.id}/edit?${params.toString()}`,
                                        );
                                      }}
                                    >
                                      {t("actions.editSlot")}
                                    </ContextMenuItem>
                                    <ContextMenuItem
                                      disabled={pending}
                                      onClick={() =>
                                        router.push(
                                          `/school/sections/${slot.section.id}`,
                                        )
                                      }
                                    >
                                      {t("actions.viewSection")}
                                    </ContextMenuItem>
                                    <ContextMenuSeparator />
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
                                            originalDate: todayInputDate(),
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
                                          setReplacementEndTime(slot.endTime);
                                          setReplacementRoom("");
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
                                          disabled={pending}
                                          onClick={() => openCancelDialog(slot)}
                                        >
                                          Cancel class
                                        </ContextMenuItem>
                                      )
                                    ) : null}
                                    <ContextMenuItem
                                      variant="destructive"
                                      disabled={pending}
                                      onClick={() => setSlotToDelete(slot)}
                                    >
                                      {t("actions.deleteSlot")}
                                    </ContextMenuItem>
                                  </ContextMenuContent>
                                </ContextMenu>
                              );
                            })}
                          </div>
                        ) : (
                          <div className="flex h-10 items-center justify-center">
                            <div className="h-px w-full bg-gray-200 dark:bg-gray-700" />
                          </div>
                        )}
                      </section>
                    </ContextMenuTrigger>
                    <ContextMenuContent>
                      <ContextMenuLabel>{dayLabel(day)}</ContextMenuLabel>
                      <ContextMenuSeparator />
                      <ContextMenuItem
                        disabled={!copiedSlotId}
                        onClick={() => onPasteDay(day)}
                      >
                        {t("actions.pasteCopiedHere")}
                      </ContextMenuItem>
                    </ContextMenuContent>
                  </ContextMenu>
                );
              })}
            </div>

            <div className="hidden overflow-x-auto md:block">
              <div className="min-w-200 rounded-md border">
                <div className="grid grid-cols-8 border-b bg-muted/40">
                  <div className="border-r p-2 text-xs text-center font-medium text-muted-foreground">
                    Time
                  </div>
                  {days.map((day) => (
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

                <div>
                  {timeSlots.map((timeSlot) => (
                    <div
                      key={timeSlot}
                      className="grid grid-cols-8 border-b last:border-b-0"
                    >
                      <div className="flex items-center justify-center border-r bg-muted/20 p-2 text-sm font-medium text-muted-foreground">
                        {formatTimetableTime(timeSlot, locale)}
                      </div>

                      {days.map((day) => {
                        const slotsForTimeSlot = getSlotsForTimeSlot(
                          day,
                          timeSlot,
                        );
                        const isCurrentTime =
                          nowContext &&
                          nowContext.dayOfWeek === day &&
                          Math.floor(nowContext.nowMinutes / 60) ===
                            Number.parseInt(timeSlot.split(":")[0] ?? "0", 10);

                        return (
                          <ContextMenu key={`${day}-${timeSlot}`}>
                            <ContextMenuTrigger asChild>
                              <div
                                className={cn(
                                  "min-h-20 border-r p-1.5 last:border-r-0",
                                  isCurrentTime &&
                                    "bg-blue-50/70 dark:bg-blue-950/20",
                                )}
                                onDragOver={(event) => event.preventDefault()}
                                onDrop={(event) => {
                                  event.preventDefault();
                                  const slotId =
                                    event.dataTransfer.getData("text/plain");
                                  if (!slotId) return;
                                  onDropTimeSlot(day, slotId);
                                }}
                              >
                                {slotsForTimeSlot.length > 0 ? (
                                  <div className="space-y-1">
                                    {slotsForTimeSlot.map((slot) => {
                                      const displaySlot =
                                        displaySlotForBoard(slot);
                                      return (
                                        <ContextMenu key={slot.id}>
                                          <ContextMenuTrigger asChild>
                                            <div
                                              draggable={!slot.isReplacement}
                                              onDragStart={(event) => {
                                                event.dataTransfer.setData(
                                                  "text/plain",
                                                  slot.id,
                                                );
                                                event.dataTransfer.effectAllowed =
                                                  "move";
                                              }}
                                              className={slotClassName(
                                                slot,
                                                displaySlot,
                                              )}
                                              title={`${slot.staff.name} • ${slot.section.class.name} • ${slot.section.name}`}
                                            >
                                              <div className="font-bold text-foreground">
                                                {formatTimetableTimeRange(
                                                  displaySlot.startTime,
                                                  displaySlot.endTime,
                                                  locale,
                                                )}
                                              </div>
                                              <div className="mt-1 font-medium text-foreground">
                                                {slot.section.name}
                                              </div>
                                              <div className="mt-1 text-muted-foreground font-semibold">
                                                {teacherNameFormatter(
                                                  slot.staff.name,
                                                  slot.staff.gender,
                                                )}
                                              </div>
                                              <div className="mt-1 text-muted-foreground font-medium">
                                                {slot.section.enrollments
                                                  .map(
                                                    (enroll) =>
                                                      enroll.student.name,
                                                  )
                                                  .join(", ")}
                                              </div>
                                              <div className="text-[11px] text-muted-foreground mt-1">
                                                {slot.section.class.name}
                                              </div>
                                              {slot.isReplacement ? (
                                                <div className="mt-2 flex flex-wrap gap-1">
                                                  <Badge variant="default">
                                                    Replacement
                                                  </Badge>
                                                  {replacementDateLabel(
                                                    slot,
                                                  ) ? (
                                                    <Badge variant="outline">
                                                      {replacementDateLabel(
                                                        slot,
                                                      )}
                                                    </Badge>
                                                  ) : null}
                                                </div>
                                              ) : null}
                                            </div>
                                          </ContextMenuTrigger>
                                          <ContextMenuContent>
                                            {slot.isReplacement ? (
                                              <>
                                                <ContextMenuItem
                                                  onClick={() =>
                                                    setSlotToViewReplacement(
                                                      slot,
                                                    )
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
                                              <>
                                                <ContextMenuItem
                                                  onClick={() => {
                                                    setCopiedSlotId(slot.id);
                                                    toast.success(
                                                      t("messages.copied"),
                                                    );
                                                  }}
                                                >
                                                  {t("actions.copySlot")}
                                                </ContextMenuItem>
                                                <ContextMenuItem
                                                  disabled={!copiedSlotId}
                                                  onClick={() =>
                                                    onPasteDay(day)
                                                  }
                                                >
                                                  {t("actions.pasteInto", {
                                                    day: dayLabel(day),
                                                  })}
                                                </ContextMenuItem>
                                                <ContextMenuItem
                                                  disabled={pending}
                                                  onClick={() =>
                                                    router.push(
                                                      `/school/sections/${slot.section.id}`,
                                                    )
                                                  }
                                                >
                                                  {t("actions.viewSection")}
                                                </ContextMenuItem>
                                                <ContextMenuItem
                                                  disabled={pending}
                                                  onClick={() => {
                                                    const params =
                                                      new URLSearchParams({
                                                        returnTo,
                                                      });
                                                    router.push(
                                                      `/school/timetable/${slot.id}/edit?${params.toString()}`,
                                                    );
                                                  }}
                                                >
                                                  {t("actions.editSlot")}
                                                </ContextMenuItem>
                                                <ContextMenuSeparator />
                                                <ContextMenuItem
                                                  disabled={pending}
                                                  onClick={() => {
                                                    setSlotToReplace({
                                                      ...slot,
                                                      timetableId: slot.id,
                                                      originalDate:
                                                        todayInputDate(),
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
                                                    setReplacementRoom("");
                                                    setReplacementRemark("");
                                                  }}
                                                >
                                                  Schedule replacement class
                                                </ContextMenuItem>
                                              </>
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
                                                  disabled={pending}
                                                  onClick={() =>
                                                    openCancelDialog(slot)
                                                  }
                                                >
                                                  Cancel class for date
                                                </ContextMenuItem>
                                              )
                                            ) : null}
                                            {!slot.isReplacement ? (
                                              <ContextMenuItem
                                                variant="destructive"
                                                disabled={pending}
                                                onClick={() =>
                                                  setSlotToDelete(slot)
                                                }
                                              >
                                                {t("actions.deleteSlot")}
                                              </ContextMenuItem>
                                            ) : null}
                                          </ContextMenuContent>
                                        </ContextMenu>
                                      );
                                    })}
                                  </div>
                                ) : (
                                  <div className="flex h-full items-center justify-evenly">
                                    <div className="h-px w-full bg-gray-200 dark:bg-gray-700" />
                                  </div>
                                )}
                              </div>
                            </ContextMenuTrigger>
                            <ContextMenuContent>
                              <ContextMenuLabel>
                                {dayLabel(day)} -{" "}
                                {formatTimetableTime(timeSlot, locale)}
                              </ContextMenuLabel>
                              <ContextMenuItem
                                disabled={pending}
                                onClick={() =>
                                  router.push(
                                    `/school/timetable/create?dayOfWeek=${day}&startTime=${timeSlot}`,
                                  )
                                }
                              >
                                {t("actions.createSlot")}
                              </ContextMenuItem>
                              <ContextMenuSeparator />
                              <ContextMenuItem
                                disabled={!copiedSlotId}
                                onClick={() => onPasteDay(day)}
                              >
                                {t("actions.pasteCopiedHere")}
                              </ContextMenuItem>
                            </ContextMenuContent>
                          </ContextMenu>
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
                    {teacherNameFormatter(
                      slotToViewReplacement.staff.name,
                      slotToViewReplacement.staff.gender,
                    )}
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
        open={slotToDelete != null}
        onOpenChange={(open) => {
          if (pending) return;
          if (!open) setSlotToDelete(null);
        }}
      >
        <AlertDialogContent size="sm">
          <AlertDialogHeader>
            <AlertDialogTitle>{t("dialog.title")}</AlertDialogTitle>
            <AlertDialogDescription>
              {slotToDelete
                ? t("dialog.descriptionWithSlot", {
                    day: dayLabel(slotToDelete.dayOfWeek),
                    time: (() => {
                      const displaySlot = displaySlotForUser(slotToDelete);
                      return formatTimetableTimeRange(
                        displaySlot.startTime,
                        displaySlot.endTime,
                        locale,
                      );
                    })(),
                    section: slotToDelete.section.name,
                  })
                : t("dialog.descriptionFallback")}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={pending}>
              {t("dialog.cancel")}
            </AlertDialogCancel>
            <AlertDialogAction
              type="button"
              variant="destructive"
              disabled={pending}
              onClick={(event) => {
                event.preventDefault();
                onDeleteSlot();
              }}
            >
              {pending ? t("dialog.deleting") : t("dialog.delete")}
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
                onChange={(event) =>
                  setReplacementOriginalDate(event.target.value)
                }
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
                onChange={(event) => setReplacementDate(event.target.value)}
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
                  onChange={(event) =>
                    setReplacementStartTime(event.target.value)
                  }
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
                  onChange={(event) =>
                    setReplacementEndTime(event.target.value)
                  }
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
                onChange={(event) => setReplacementRoom(event.target.value)}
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
                onChange={(event) => setReplacementRemark(event.target.value)}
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
                ? `${slotToCancel.section.class.name} / ${slotToCancel.section.name} (${formatTimetableTimeWithTimeZone(
                    slotToCancel.startTime,
                    locale,
                    timeZone,
                  )}-${formatTimetableTimeWithTimeZone(
                    slotToCancel.endTime,
                    locale,
                    timeZone,
                  )})`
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
                ? `${slotToUncancel.section.class.name} / ${slotToUncancel.section.name} (${formatTimetableTimeWithTimeZone(
                    slotToUncancel.startTime,
                    locale,
                    timeZone,
                  )}-${formatTimetableTimeWithTimeZone(
                    slotToUncancel.endTime,
                    locale,
                    timeZone,
                  )})`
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
    </div>
  );
}
