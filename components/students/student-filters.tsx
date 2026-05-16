"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TableFilterSelect } from "@/components/shared/table-filter-select";
import { useTranslations } from "next-intl";
import useInvalidParams from "@/hooks/use-invalid-params";

const STATUS_VALUES = ["ACTIVE", "INACTIVE", "GRADUATED"] as const;
const GENDER_VALUES = ["MALE", "FEMALE", "OTHER"] as const;

export function StudentFilters({
  query,
  status,
  gender,
  admissionFrom,
  admissionTo,
}: {
  query?: string;
  status?: string;
  gender?: string;
  admissionFrom?: string;
  admissionTo?: string;
}) {
  const router = useRouter();
  const t = useTranslations("SchoolEntities.students.filters");
  const commonT = useTranslations("Common");

  const resetFilters = () => {
    router.replace("/school/students", { scroll: false });
  };

  useInvalidParams(
    {
      status: { value: status, allowedValues: STATUS_VALUES },
      gender: { value: gender, allowedValues: GENDER_VALUES },
    },
    "/school/students",
  );

  return (
    <form className="grid gap-3 md:grid-cols-3">
      <div className="grid gap-2">
        <label className="text-sm font-medium" htmlFor="q">
          {t("search")}
        </label>
        <Input
          id="q"
          name="q"
          placeholder={t("searchPlaceholder")}
          defaultValue={query}
        />
      </div>
      <TableFilterSelect
        id="status"
        name="status"
        label={t("status")}
        placeholder={t("allStatuses")}
        defaultValue={status}
        options={[
          { value: "ACTIVE", label: t("statusOptions.active") },
          { value: "INACTIVE", label: t("statusOptions.inactive") },
          { value: "GRADUATED", label: t("statusOptions.graduated") },
        ]}
      />
      <TableFilterSelect
        id="gender"
        name="gender"
        label={t("gender")}
        placeholder={t("allGenders")}
        defaultValue={gender}
        options={[
          { value: "MALE", label: t("genderOptions.male") },
          { value: "FEMALE", label: t("genderOptions.female") },
          { value: "OTHER", label: t("genderOptions.other") },
        ]}
      />
      <div className="grid gap-2">
        <label className="text-sm font-medium" htmlFor="admissionFrom">
          {t("admissionFrom")}
        </label>
        <Input
          id="admissionFrom"
          name="admissionFrom"
          type="date"
          defaultValue={admissionFrom}
        />
      </div>
      <div className="grid gap-2">
        <label className="text-sm font-medium" htmlFor="admissionTo">
          {t("admissionTo")}
        </label>
        <Input
          id="admissionTo"
          name="admissionTo"
          type="date"
          defaultValue={admissionTo}
        />
      </div>
      <div className="flex gap-2 items-end">
        <Button type="submit">{commonT("apply")}</Button>
        <Button type="button" variant="outline" onClick={resetFilters}>
          {commonT("reset")}
        </Button>
      </div>
    </form>
  );
}
