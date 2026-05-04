"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import type { DayOfWeek } from "@/app/generated/prisma/enums";
import {
  deleteTimetableSlotById,
  duplicateTimetableSlot,
  moveTimetableSlot,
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
  convertTimetableSlotToTimeZone,
  formatTimetableTime,
  formatTimetableTimeRange,
} from "@/lib/formatter";
import {
  getTimetableSlotBackgroundClass,
  getTimetableSlotState,
} from "@/lib/timetable-highlight";
import { cn } from "@/lib/utils";
import { useLocale, useTranslations } from "next-intl";
import { useTimetableNowContext } from "@/hooks/use-timetable-now-context";

type Slot = {
  id: string;
  dayOfWeek: DayOfWeek;
  startTime: string;
  endTime: string;
  staff: { id: string; name: string };
  section: { id: string; name: string; class: { id: string; name: string } };
};

const days: DayOfWeek[] = ["MON", "TUE", "WED", "THU", "FRI", "SAT", "SUN"];

// Generate time slots dynamically based on timetable data
const generateTimeSlots = (slots: Slot[]) => {
  if (slots.length === 0) return [];

  // Get all unique start times from timetable slots
  const startTimes = slots.map((slot) => slot.startTime);
  const uniqueStartTimes = Array.from(new Set(startTimes)).sort();

  return uniqueStartTimes;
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
  const nowContext = useTimetableNowContext(timeZone);

  // Generate dynamic time slots based on actual timetable data
  const timeSlots = generateTimeSlots(slots);

  const byDay = useMemo(() => {
    const map = new Map<DayOfWeek, Slot[]>();
    for (const day of days) map.set(day, []);
    for (const slot of slots) {
      map.get(slot.dayOfWeek)?.push(slot);
    }
    for (const day of days) {
      map.get(day)?.sort((a, b) => a.startTime.localeCompare(b.startTime));
    }
    return map;
  }, [slots]);

  // Function to get slots for a specific time slot
  const getSlotsForTimeSlot = (day: DayOfWeek, timeSlot: string) => {
    const daySlots = byDay.get(day) || [];
    return daySlots.filter((slot) => slot.startTime === timeSlot);
  };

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

  const onDropTimeSlot = (day: DayOfWeek, timeSlot: string, slotId: string) => {
    startTransition(async () => {
      const result = await moveTimetableSlot(slotId, day);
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

  return (
    <div
      id="drag-drop-timetable"
      className="rounded-lg border bg-background p-4"
    >
      <div className="mb-4 flex items-center justify-between gap-4">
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

      <div>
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
                          "rounded-md border p-3",
                          isActiveDay && "border-emerald-300 bg-emerald-50/40",
                        )}
                        onDragOver={(event) => event.preventDefault()}
                        onDrop={(event) => {
                          event.preventDefault();
                          const slotId =
                            event.dataTransfer.getData("text/plain");
                          if (!slotId) return;
                          onDropTimeSlot(
                            day,
                            daySlots[0]?.startTime ?? "00:00",
                            slotId,
                          );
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
                            {daySlots.map((slot) => (
                              <ContextMenu key={slot.id}>
                                <ContextMenuTrigger asChild>
                                  <div
                                    draggable
                                    onDragStart={(event) => {
                                      event.dataTransfer.setData(
                                        "text/plain",
                                        slot.id,
                                      );
                                      event.dataTransfer.effectAllowed = "move";
                                    }}
                                    className={cn(
                                      "cursor-grab rounded-md border bg-background p-2 text-xs shadow-sm hover:border-primary/60 hover:ring-1 hover:ring-primary/30 active:cursor-grabbing",
                                      getTimetableSlotBackgroundClass(
                                        nowContext
                                          ? getTimetableSlotState(
                                              timeZone &&
                                                timeZone !== sourceTimeZone
                                                ? convertTimetableSlotToTimeZone(
                                                    slot,
                                                    sourceTimeZone,
                                                    timeZone,
                                                  )
                                                : slot,
                                              nowContext,
                                            )
                                          : "default",
                                      ),
                                      copiedSlotId === slot.id &&
                                        "border-primary/60 ring-1 ring-primary/30",
                                      pending &&
                                        "pointer-events-none opacity-70",
                                    )}
                                    title={`${slot.staff.name} • ${slot.section.class.name} • ${slot.section.name}`}
                                  >
                                    <div className="font-medium">
                                      {(() => {
                                        const displaySlot =
                                          timeZone &&
                                          timeZone !== sourceTimeZone
                                            ? convertTimetableSlotToTimeZone(
                                                slot,
                                                sourceTimeZone,
                                                timeZone,
                                              )
                                            : slot;

                                        return formatTimetableTimeRange(
                                          displaySlot.startTime,
                                          displaySlot.endTime,
                                          locale,
                                          timeZone,
                                        );
                                      })()}
                                    </div>
                                    <div className="mt-1 text-muted-foreground">
                                      {slot.section.name}
                                    </div>
                                    <div className="mt-1 text-muted-foreground">
                                      {"Tr. " + slot.staff.name}
                                    </div>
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
                                    onClick={() => {
                                      router.push(
                                        `/school/sections/${slot.section.id}`,
                                      );
                                    }}
                                  >
                                    {t("actions.viewSection")}
                                  </ContextMenuItem>
                                  <ContextMenuSeparator />
                                  <ContextMenuItem
                                    variant="destructive"
                                    disabled={pending}
                                    onClick={() => setSlotToDelete(slot)}
                                  >
                                    {t("actions.deleteSlot")}
                                  </ContextMenuItem>
                                </ContextMenuContent>
                              </ContextMenu>
                            ))}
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
              <div className="min-w-200">
                {/* Calendar Grid Header */}
                <div className="mb-2 grid grid-cols-8 gap-1 border-b pb-2">
                  <div className="p-2 text-xs font-medium text-muted-foreground">
                    Time
                  </div>
                  {days.map((day) => (
                    <div
                      key={day}
                      className={cn(
                        "p-2 text-center text-xs font-medium",
                        nowContext?.dayOfWeek === day
                          ? "font-semibold text-foreground"
                          : "text-muted-foreground",
                      )}
                    >
                      <div>{dayLabel(day)}</div>
                      {nowContext?.dayOfWeek === day && (
                        <span className="mt-1 inline-block h-2 w-2 rounded-full bg-emerald-500" />
                      )}
                    </div>
                  ))}
                </div>

                {/* Calendar Grid Body */}
                <div className="space-y-1">
                  {timeSlots.map((timeSlot) => (
                    <div key={timeSlot} className="grid grid-cols-8 gap-1">
                      {/* Time label */}
                      <div className="flex items-center justify-center border-b p-2 text-sm font-medium text-muted-foreground">
                        {formatTimetableTime(timeSlot, locale)}
                      </div>

                      {/* Day columns */}
                      {days.map((day) => {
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
                          <ContextMenu key={`${day}-${timeSlot}`}>
                            <ContextMenuTrigger asChild>
                              <div
                                className={cn(
                                  "min-h-15 border border-gray-100 p-1 dark:border-gray-800",
                                  isCurrentTime &&
                                    "border-blue-200 bg-blue-50 dark:border-blue-800 dark:bg-blue-950/20",
                                )}
                                onDragOver={(event) => event.preventDefault()}
                                onDrop={(event) => {
                                  event.preventDefault();
                                  const slotId =
                                    event.dataTransfer.getData("text/plain");
                                  if (!slotId) return;
                                  onDropTimeSlot(day, timeSlot, slotId);
                                }}
                              >
                                {slotsForTimeSlot.length > 0 ? (
                                  <div className="space-y-1">
                                    {slotsForTimeSlot.map((slot) => (
                                      <ContextMenu key={slot.id}>
                                        <ContextMenuTrigger asChild>
                                          <div
                                            draggable
                                            onDragStart={(event) => {
                                              event.dataTransfer.setData(
                                                "text/plain",
                                                slot.id,
                                              );
                                              event.dataTransfer.effectAllowed =
                                                "move";
                                            }}
                                            className={cn(
                                              "cursor-grab rounded-md border bg-background p-2 text-xs shadow-sm hover:border-primary/60 hover:ring-1 hover:ring-primary/30 active:cursor-grabbing",
                                              getTimetableSlotBackgroundClass(
                                                nowContext
                                                  ? getTimetableSlotState(
                                                      timeZone &&
                                                        timeZone !==
                                                          sourceTimeZone
                                                        ? convertTimetableSlotToTimeZone(
                                                            slot,
                                                            sourceTimeZone,
                                                            timeZone,
                                                          )
                                                        : slot,
                                                      nowContext,
                                                    )
                                                  : "default",
                                              ),
                                              copiedSlotId === slot.id &&
                                                "border-primary/60 ring-1 ring-primary/30",
                                              pending &&
                                                "pointer-events-none opacity-70",
                                            )}
                                            title={`${slot.staff.name} • ${slot.section.class.name} • ${slot.section.name}`}
                                          >
                                            <div className="font-medium">
                                              {(() => {
                                                const displaySlot =
                                                  timeZone &&
                                                  timeZone !== sourceTimeZone
                                                    ? convertTimetableSlotToTimeZone(
                                                        slot,
                                                        sourceTimeZone,
                                                        timeZone,
                                                      )
                                                    : slot;

                                                return formatTimetableTimeRange(
                                                  displaySlot.startTime,
                                                  displaySlot.endTime,
                                                  locale,
                                                  timeZone,
                                                );
                                              })()}
                                            </div>
                                            <div className="mt-1 text-muted-foreground">
                                              {slot.section.name}
                                            </div>
                                            <div className="mt-1 text-muted-foreground">
                                              {"Tr. " + slot.staff.name}
                                            </div>
                                          </div>
                                        </ContextMenuTrigger>
                                        <ContextMenuContent>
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
                                            onClick={() => onPasteDay(day)}
                                          >
                                            {t("actions.pasteInto", {
                                              day: dayLabel(day),
                                            })}
                                          </ContextMenuItem>
                                          <ContextMenuItem
                                            disabled={pending}
                                            onClick={() => {
                                              router.push(
                                                `/school/sections/${slot.section.id}`,
                                              );
                                            }}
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
                                            variant="destructive"
                                            disabled={pending}
                                            onClick={() =>
                                              setSlotToDelete(slot)
                                            }
                                          >
                                            {t("actions.deleteSlot")}
                                          </ContextMenuItem>
                                        </ContextMenuContent>
                                      </ContextMenu>
                                    ))}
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
                                onClick={() => {
                                  router.push(
                                    `/school/timetable/create?dayOfWeek=${day}&startTime=${timeSlot}`,
                                  );
                                }}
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
                      const displaySlot =
                        timeZone && timeZone !== sourceTimeZone
                          ? convertTimetableSlotToTimeZone(
                              slotToDelete,
                              sourceTimeZone,
                              timeZone,
                            )
                          : slotToDelete;
                      return formatTimetableTimeRange(
                        displaySlot.startTime,
                        displaySlot.endTime,
                        locale,
                        timeZone,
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
    </div>
  );
}
