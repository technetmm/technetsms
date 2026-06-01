"use client";

import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { TableFilterSelect } from "@/components/shared/table-filter-select";
import { Button } from "@/components/ui/button";
import { TABLE_FILTER_ALL_VALUE } from "@/lib/table-filters";
import { DayOfWeek } from "@/app/generated/prisma/enums";
import { useTranslations } from "next-intl";
import useInvalidParams from "@/hooks/use-invalid-params";

export function TimetableFilters({
  q,
  dayOfWeek,
  timeZone,
  resetPath = "/school/timetable",
}: {
  q?: string;
  dayOfWeek?: DayOfWeek;
  timeZone?: string;
  resetPath?: string;
}) {
  const t = useTranslations("SchoolEntities.timetable.filters");
  const commonT = useTranslations("Common");

  useInvalidParams(
    {
      dayOfWeek: {
        value: dayOfWeek,
        allowedValues: [
          DayOfWeek.MON,
          DayOfWeek.TUE,
          DayOfWeek.WED,
          DayOfWeek.THU,
          DayOfWeek.FRI,
          DayOfWeek.SAT,
          DayOfWeek.SUN,
        ] as const,
      },
    },
    "/school/timetable",
  );

  return (
    <form className="grid gap-4 md:grid-cols-4" method="get">
      {timeZone ? (
        <input type="hidden" name="timeZone" value={timeZone} />
      ) : null}
      <div className="grid gap-2 md:col-span-2">
        <Label htmlFor="q">{t("search")}</Label>
        <Input
          id="q"
          name="q"
          defaultValue={q}
          placeholder={t("searchPlaceholder")}
        />
      </div>
      <TableFilterSelect
        id="dayOfWeek"
        name="dayOfWeek"
        label={t("day")}
        placeholder={t("allDays")}
        defaultValue={dayOfWeek ?? TABLE_FILTER_ALL_VALUE}
        options={[
          { value: DayOfWeek.MON, label: t("days.mon") },
          { value: DayOfWeek.TUE, label: t("days.tue") },
          { value: DayOfWeek.WED, label: t("days.wed") },
          { value: DayOfWeek.THU, label: t("days.thu") },
          { value: DayOfWeek.FRI, label: t("days.fri") },
          { value: DayOfWeek.SAT, label: t("days.sat") },
          { value: DayOfWeek.SUN, label: t("days.sun") },
        ]}
      />
      <div className="flex items-end gap-2">
        <Button type="submit">{commonT("apply")}</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => (window.location.href = resetPath)}
        >
          {commonT("reset")}
        </Button>
      </div>
    </form>
  );
}
