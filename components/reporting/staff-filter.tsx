"use client";

import { useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

export function StaffFilter({
  staffList,
  defaultStaffId,
}: {
  staffList: { id: string; name: string }[];
  defaultStaffId?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const t = useTranslations("ReportingPage.filters");

  const handleStaffChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    const params = new URLSearchParams(searchParams.toString());
    if (val) {
      params.set("staffId", val);
    } else {
      params.delete("staffId");
    }
    params.delete("sectionId");
    router.push(`?${params.toString()}`);
  };

  const staffValues = useMemo(
    () => new Set(staffList.map((staff) => staff.id)),
    [staffList],
  );
  const staffIdParam = searchParams.get("staffId");
  const validDefaultStaffId =
    defaultStaffId && staffValues.has(defaultStaffId) ? defaultStaffId : "";
  const currentStaffId =
    staffIdParam && staffValues.has(staffIdParam)
      ? staffIdParam
      : validDefaultStaffId;

  useEffect(() => {
    if (!staffIdParam || staffValues.has(staffIdParam)) return;

    const params = new URLSearchParams(searchParams.toString());
    if (validDefaultStaffId) {
      params.set("staffId", validDefaultStaffId);
    } else {
      params.delete("staffId");
    }
    const query = params.toString();
    router.replace(query ? `?${query}` : window.location.pathname, {
      scroll: false,
    });
  }, [router, searchParams, staffIdParam, staffValues, validDefaultStaffId]);

  return (
    <NativeSelect
      value={currentStaffId}
      onChange={handleStaffChange}
      className="w-50"
    >
      <NativeSelectOption value="" disabled>
        {t("selectStaff")}
      </NativeSelectOption>
      {staffList.map((staff) => (
        <NativeSelectOption key={staff.id} value={staff.id}>
          {staff.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
