"use client";

import { useRouter, useSearchParams } from "next/navigation";
import {
  NativeSelect,
  NativeSelectOption,
} from "@/components/ui/native-select";

export function StudentFilter({
  studentList,
  defaultStudentId,
}: {
  studentList: { id: string; name: string }[];
  defaultStudentId?: string;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();

  const handleStudentChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    const params = new URLSearchParams(searchParams.toString());
    if (val) {
      params.set("studentId", val);
    } else {
      params.delete("studentId");
    }
    router.push(`?${params.toString()}`);
  };

  const currentStudentId =
    searchParams.get("studentId") || defaultStudentId || "";

  return (
    <NativeSelect
      value={currentStudentId}
      onChange={handleStudentChange}
      className="w-50"
    >
      <NativeSelectOption value="" disabled>
        Select Student
      </NativeSelectOption>
      {studentList.map((student) => (
        <NativeSelectOption key={student.id} value={student.id}>
          {student.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
