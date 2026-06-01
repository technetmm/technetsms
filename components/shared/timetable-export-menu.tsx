"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExportMenu } from "@/components/shared/export-menu";
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "@/components/ui/combobox";

const FALLBACK_TIME_ZONES = [
  "UTC",
  "Asia/Yangon",
  "Asia/Bangkok",
  "Asia/Singapore",
  "Asia/Tokyo",
  "Europe/London",
  "Europe/Paris",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
];

type ExportResult = {
  status: "idle" | "success" | "error";
  message?: string;
  url?: string;
  fileName?: string;
  mimeType?: string;
  base64?: string;
};

type ExportLanguage = "en" | "my";
type ExportAction = (
  timeZone?: string,
  language?: ExportLanguage,
) => Promise<ExportResult>;

export function TimetableExportMenu({
  exportExcel,
  exportPdf,
  timeZone,
  pdfLanguageOptions = false,
}: {
  exportExcel?: ExportAction;
  exportPdf?: ExportAction;
  timeZone: string;
  pdfLanguageOptions?: boolean;
}) {
  const router = useRouter();
  const [selectedTimeZone, setSelectedTimeZone] = useState(timeZone);
  const [pending, startTransition] = useTransition();
  const timeZoneOptions = useMemo(() => {
    const supported =
      typeof Intl.supportedValuesOf === "function"
        ? Intl.supportedValuesOf("timeZone")
        : [];
    const options = supported.length > 0 ? supported : FALLBACK_TIME_ZONES;
    return options.includes(timeZone) ? options : [timeZone, ...options];
  }, [timeZone]);

  useEffect(() => {
    setSelectedTimeZone(timeZone);
  }, [timeZone]);

  const changeTimeZone = (value: string) => {
    setSelectedTimeZone(value);
    startTransition(() => {
      const url = new URL(window.location.href);
      url.searchParams.set("timeZone", value);
      router.replace(`${url.pathname}?${url.searchParams.toString()}`, {
        scroll: false,
      });
    });
  };
  const exportItems = [
    exportExcel
      ? {
          label: "Export Excel",
          action: () => exportExcel(selectedTimeZone),
        }
      : null,
    exportPdf && pdfLanguageOptions
      ? {
          label: "Export PDF (English)",
          action: () => exportPdf(selectedTimeZone, "en"),
        }
      : null,
    exportPdf && pdfLanguageOptions
      ? {
          label: "Export PDF (Myanmar)",
          action: () => exportPdf(selectedTimeZone, "my"),
        }
      : null,
    exportPdf && !pdfLanguageOptions
      ? { label: "Export PDF", action: () => exportPdf(selectedTimeZone) }
      : null,
  ].filter((item) => item != null);

  return (
    <div className="flex flex-wrap items-end justify-end gap-2">
      <div className="grid gap-1">
        <Combobox
          items={timeZoneOptions}
          value={selectedTimeZone}
          onValueChange={(value) => changeTimeZone(value as string)}
        >
          <ComboboxInput
            className="w-56"
            disabled={pending}
            placeholder="Search timezone..."
          />
          <ComboboxContent>
            <ComboboxEmpty>No timezone found.</ComboboxEmpty>
            <ComboboxList>
              {(item) => (
                <ComboboxItem key={item} value={item}>
                  {item}
                </ComboboxItem>
              )}
            </ComboboxList>
          </ComboboxContent>
        </Combobox>
      </div>
      <ExportMenu items={exportItems} />
    </div>
  );
}
