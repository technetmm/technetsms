"use client";

import { useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

const MONTHS = [
  { value: "1", label: "January" },
  { value: "2", label: "February" },
  { value: "3", label: "March" },
  { value: "4", label: "April" },
  { value: "5", label: "May" },
  { value: "6", label: "June" },
  { value: "7", label: "July" },
  { value: "8", label: "August" },
  { value: "9", label: "September" },
  { value: "10", label: "October" },
  { value: "11", label: "November" },
  { value: "12", label: "December" },
];

export function MonthYearFilter({
  defaultMonth,
  defaultYear,
}: {
  defaultMonth: number;
  defaultYear: number;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const handleMonthChange = (val: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("month", val);
    if (!params.has("year")) params.set("year", defaultYear.toString());
    router.push(`?${params.toString()}`);
  };

  const handleYearChange = (val: string) => {
    const params = new URLSearchParams(searchParams.toString());
    params.set("year", val);
    if (!params.has("month")) params.set("month", defaultMonth.toString());
    router.push(`?${params.toString()}`);
  };

  const currentY = new Date().getFullYear();
  const years = useMemo(
    () => [currentY - 2, currentY - 1, currentY, currentY + 1].map(String),
    [currentY],
  );
  const monthValues = useMemo(
    () => new Set(MONTHS.map((month) => month.value)),
    [],
  );
  const yearValues = useMemo(() => new Set(years), [years]);
  const monthParam = searchParams.get("month");
  const yearParam = searchParams.get("year");
  const currentMonth =
    monthParam && monthValues.has(monthParam)
      ? monthParam
      : defaultMonth.toString();
  const currentYear =
    yearParam && yearValues.has(yearParam) ? yearParam : defaultYear.toString();

  useEffect(() => {
    const hasInvalidMonth = Boolean(monthParam && !monthValues.has(monthParam));
    const hasInvalidYear = Boolean(yearParam && !yearValues.has(yearParam));

    if (!hasInvalidMonth && !hasInvalidYear) return;

    const params = new URLSearchParams(searchParams.toString());
    if (hasInvalidMonth) params.set("month", defaultMonth.toString());
    if (hasInvalidYear) params.set("year", defaultYear.toString());
    router.replace(`?${params.toString()}`, { scroll: false });
  }, [
    defaultMonth,
    defaultYear,
    monthParam,
    monthValues,
    router,
    searchParams,
    yearParam,
    yearValues,
  ]);

  return (
    <div className="flex items-center gap-4">
      <Select value={currentMonth} onValueChange={handleMonthChange}>
        <SelectTrigger className="w-37.5">
          <SelectValue placeholder="Select Month" />
        </SelectTrigger>
        <SelectContent>
          {MONTHS.map((m) => (
            <SelectItem key={m.value} value={m.value}>
              {m.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      <Select value={currentYear} onValueChange={handleYearChange}>
        <SelectTrigger className="w-30">
          <SelectValue placeholder="Select Year" />
        </SelectTrigger>
        <SelectContent>
          {years.map((y) => (
            <SelectItem key={y} value={y}>
              {y}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}
