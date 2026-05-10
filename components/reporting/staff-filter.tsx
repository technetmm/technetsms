"use client";

import { useRouter, useSearchParams } from "next/navigation";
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

  const handleStaffChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    const params = new URLSearchParams(searchParams.toString());
    if (val) {
      params.set("staffId", val);
    } else {
      params.delete("staffId");
    }
    router.push(`?${params.toString()}`);
  };

  const currentStaffId = searchParams.get("staffId") || defaultStaffId || "";

  return (
    <NativeSelect
      value={currentStaffId}
      onChange={handleStaffChange}
      className="w-50"
    >
      <NativeSelectOption value="" disabled>
        Select Staff
      </NativeSelectOption>
      {staffList.map((staff) => (
        <NativeSelectOption key={staff.id} value={staff.id}>
          {staff.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
