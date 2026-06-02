"use client";

import { useEffect, useMemo } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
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
  const t = useTranslations("ReportingPage.filters");

  const handleStudentChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    const val = e.target.value;
    const params = new URLSearchParams(searchParams.toString());
    if (val) {
      params.set("studentId", val);
    } else {
      params.delete("studentId");
    }
    params.delete("sectionId");
    router.push(`?${params.toString()}`);
  };

  const studentValues = useMemo(
    () => new Set(studentList.map((student) => student.id)),
    [studentList],
  );
  const studentIdParam = searchParams.get("studentId");
  const validDefaultStudentId =
    defaultStudentId && studentValues.has(defaultStudentId)
      ? defaultStudentId
      : "";
  const currentStudentId =
    studentIdParam && studentValues.has(studentIdParam)
      ? studentIdParam
      : validDefaultStudentId;

  useEffect(() => {
    if (!studentIdParam || studentValues.has(studentIdParam)) return;

    const params = new URLSearchParams(searchParams.toString());
    if (validDefaultStudentId) {
      params.set("studentId", validDefaultStudentId);
    } else {
      params.delete("studentId");
    }
    const query = params.toString();
    router.replace(query ? `?${query}` : window.location.pathname, {
      scroll: false,
    });
  }, [
    router,
    searchParams,
    studentIdParam,
    studentValues,
    validDefaultStudentId,
  ]);

  return (
    <NativeSelect
      value={currentStudentId}
      onChange={handleStudentChange}
      className="w-50"
    >
      <NativeSelectOption value="" disabled>
        {t("selectStudent")}
      </NativeSelectOption>
      {studentList.map((student) => (
        <NativeSelectOption key={student.id} value={student.id}>
          {student.name}
        </NativeSelectOption>
      ))}
    </NativeSelect>
  );
}
