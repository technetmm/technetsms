"use client";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TableFilterSelect } from "@/components/shared/table-filter-select";
import { TABLE_FILTER_ALL_VALUE, parseTextParam } from "@/lib/table-filters";

type StaffOption = {
  id: string;
  name: string;
};

export function ClassScheduleFilters({
  q,
  staffId,
  dateFrom,
  dateTo,
  staff,
  resetPath,
  searchPlaceholder,
  dateFromLabel,
  dateToLabel,
}: {
  q?: string;
  staffId?: string;
  dateFrom?: string;
  dateTo?: string;
  staff: StaffOption[];
  resetPath: string;
  searchPlaceholder: string;
  dateFromLabel: string;
  dateToLabel: string;
}) {
  return (
    <form className="grid gap-4 md:grid-cols-4" method="get">
      <div className="grid gap-2 md:col-span-2">
        <Label htmlFor="q">Search</Label>
        <Input
          id="q"
          name="q"
          defaultValue={q}
          placeholder={searchPlaceholder}
        />
      </div>
      <TableFilterSelect
        id="staffId"
        name="staffId"
        label="Teacher"
        placeholder="All teachers"
        defaultValue={staffId ?? TABLE_FILTER_ALL_VALUE}
        options={staff.map((item) => ({
          value: item.id,
          label: item.name,
        }))}
      />
      <div className="grid gap-2">
        <Label htmlFor="dateFrom">{dateFromLabel}</Label>
        <Input
          id="dateFrom"
          name="dateFrom"
          type="date"
          defaultValue={parseTextParam(dateFrom)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="dateTo">{dateToLabel}</Label>
        <Input
          id="dateTo"
          name="dateTo"
          type="date"
          defaultValue={parseTextParam(dateTo)}
        />
      </div>
      <div className="flex items-end gap-2">
        <Button type="submit">Apply</Button>
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            window.location.href = resetPath;
          }}
        >
          Reset
        </Button>
      </div>
    </form>
  );
}
