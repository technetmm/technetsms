"use client";

import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { TableFilterSelect } from "../shared/table-filter-select";
import { Button } from "../ui/button";
import { parseTextParam } from "@/lib/table-filters";
import { useTranslations } from "next-intl";
import useInvalidParams from "@/hooks/use-invalid-params";

const ROLE_VALUES = ["SCHOOL_ADMIN", "TEACHER"] as const;
const STATUS_VALUES = ["ACTIVE", "ONLEAVE", "RESIGNED", "TERMINATED"] as const;

export function StaffFilters({
  q,
  status,
  role,
  hireFrom,
  hireTo,
}: {
  q?: string;
  status?: string;
  role?: string;
  hireFrom?: string;
  hireTo?: string;
}) {
  const t = useTranslations("SchoolEntities.staff.filters");
  const commonT = useTranslations("Common");

  useInvalidParams(
    {
      status: { value: status, allowedValues: STATUS_VALUES },
      role: { value: role, allowedValues: ROLE_VALUES },
    },
    "/school/staff",
  );

  return (
    <form className="grid gap-4 md:grid-cols-4" method="get">
      <div className="grid gap-2 md:col-span-2">
        <Label htmlFor="q">{t("search")}</Label>
        <Input
          id="q"
          name="q"
          defaultValue={q}
          placeholder={t("searchPlaceholder")}
        />
      </div>
      <TableFilterSelect
        id="role"
        name="role"
        label={t("role")}
        placeholder={t("allRoles")}
        defaultValue={role}
        options={[
          { value: "SCHOOL_ADMIN", label: t("roleOptions.schoolAdmin") },
          { value: "TEACHER", label: t("roleOptions.teacher") },
        ]}
      />
      <TableFilterSelect
        id="status"
        name="status"
        label={t("status")}
        placeholder={t("allStatuses")}
        defaultValue={status}
        options={[
          { value: "ACTIVE", label: t("statusOptions.active") },
          { value: "ONLEAVE", label: t("statusOptions.onLeave") },
          { value: "RESIGNED", label: t("statusOptions.resigned") },
          { value: "TERMINATED", label: t("statusOptions.terminated") },
        ]}
      />
      <div className="grid gap-2">
        <Label htmlFor="hireFrom">{t("hireFrom")}</Label>
        <Input
          id="hireFrom"
          name="hireFrom"
          type="date"
          defaultValue={parseTextParam(hireFrom)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="hireTo">{t("hireTo")}</Label>
        <Input
          id="hireTo"
          name="hireTo"
          type="date"
          defaultValue={parseTextParam(hireTo)}
        />
      </div>
      <div className="flex items-end gap-2">
        <Button type="submit">{commonT("apply")}</Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => (window.location.href = "/school/staff")}
        >
          {commonT("reset")}
        </Button>
      </div>
    </form>
  );
}
