"use client";

import { ExportMenu } from "@/components/shared/export-menu";

type ExportResult = {
  status: "idle" | "success" | "error";
  message?: string;
  url?: string;
};

type ExportAction = () => Promise<ExportResult>;

export function TimetableExportMenu({
  exportExcel,
  exportPdf,
}: {
  exportExcel: ExportAction;
  exportPdf: ExportAction;
}) {
  return (
    <ExportMenu
      items={[
        { label: "Export Excel", action: exportExcel },
        { label: "Export PDF", action: exportPdf },
      ]}
    />
  );
}
