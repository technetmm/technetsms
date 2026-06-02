"use client";

import { useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

export function SectionFilter({
  sections,
  defaultSectionId,
}: {
  sections: { id: string; name: string; className: string }[];
  defaultSectionId?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("ReportingPage.filters");

  const handleSectionChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    const params = new URLSearchParams(searchParams.toString());
    if (val) {
      params.set("sectionId", val);
    } else {
      params.delete("sectionId");
    }
    router.push(`?${params.toString()}`);
  };

  const sectionValues = useMemo(
    () => new Set(sections.map((s) => s.id)),
    [sections],
  );
  const sectionIdParam = searchParams.get("sectionId");
  const validDefaultSectionId =
    defaultSectionId && sectionValues.has(defaultSectionId)
      ? defaultSectionId
      : "";
  const currentSectionId =
    sectionIdParam && sectionValues.has(sectionIdParam)
      ? sectionIdParam
      : validDefaultSectionId;

  useEffect(() => {
    if (!sectionIdParam || sectionValues.has(sectionIdParam)) return;

    const params = new URLSearchParams(searchParams.toString());
    if (validDefaultSectionId) {
      params.set("sectionId", validDefaultSectionId);
    } else {
      params.delete("sectionId");
    }
    const query = params.toString();
    router.replace(query ? `?${query}` : window.location.pathname, {
      scroll: false,
    });
  }, [
    router,
    searchParams,
    sectionIdParam,
    sectionValues,
    validDefaultSectionId,
  ]);

  return (
    <NativeSelect
      value={currentSectionId}
      onChange={handleSectionChange}
      className="w-50"
    >
      <NativeSelectOption value="">
        {t("allSections")}
      </NativeSelectOption>
      {sections.map((section) => (
        <NativeSelectOption key={section.id} value={section.id}>
          {section.className} - {section.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
