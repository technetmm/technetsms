"use client";

import { Input } from "../ui/input";
import { Label } from "../ui/label";
import { TableFilterSelect } from "../shared/table-filter-select";
import { Button } from "../ui/button";
import { parseTextParam, TABLE_FILTER_ALL_VALUE } from "@/lib/table-filters";
import { useTranslations } from "next-intl";
import { UserRole } from "@/app/generated/prisma/enums";
import useInvalidParams from "@/hooks/use-invalid-params";

export function AccountFilters({
  q,
  role,
  status,
  createdFrom,
  createdTo,
  currentUserRole,
}: {
  q?: string;
  role?: string;
  status?: string;
  createdFrom?: string;
  createdTo?: string;
  currentUserRole?: UserRole;
}) {
  const t = useTranslations("SchoolAccounts.filters");
  const commonT = useTranslations("Common");

  const ROLE_VALUES = [
    ...(currentUserRole === UserRole.SUPER_ADMIN
      ? ["SUPER_ADMIN", "SCHOOL_SUPER_ADMIN"]
      : []),
    "SCHOOL_ADMIN",
    "TEACHER",
    "STUDENT",
  ] as const;

  useInvalidParams(
    {
      role: { value: role, allowedValues: ROLE_VALUES },
      status: { value: status, allowedValues: ["verified", "pending"] },
    },
    "/school/accounts",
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
        defaultValue={role ?? TABLE_FILTER_ALL_VALUE}
        options={[
          ...(currentUserRole === UserRole.SUPER_ADMIN
            ? [
                { value: "SUPER_ADMIN", label: t("roleOptions.superAdmin") },
                {
                  value: "SCHOOL_SUPER_ADMIN",
                  label: t("roleOptions.schoolSuperAdmin"),
                },
              ]
            : []),
          { value: "SCHOOL_ADMIN", label: t("roleOptions.schoolAdmin") },
          { value: "TEACHER", label: t("roleOptions.teacher") },
          { value: "STUDENT", label: t("roleOptions.student") },
        ]}
      />
      <TableFilterSelect
        id="status"
        name="status"
        label={t("verificationStatus")}
        placeholder={t("allStatuses")}
        defaultValue={status ?? TABLE_FILTER_ALL_VALUE}
        options={[
          { value: "verified", label: t("statusOptions.verified") },
          { value: "pending", label: t("statusOptions.pending") },
        ]}
      />
      <div className="grid gap-2">
        <Label htmlFor="createdFrom">{t("createdFrom")}</Label>
        <Input
          id="createdFrom"
          name="createdFrom"
          type="date"
          defaultValue={parseTextParam(createdFrom)}
        />
      </div>
      <div className="grid gap-2">
        <Label htmlFor="createdTo">{t("createdTo")}</Label>
        <Input
          id="createdTo"
          name="createdTo"
          type="date"
          defaultValue={parseTextParam(createdTo)}
        />
      </div>
      <div className="flex items-end gap-2">
        <Button type="submit">{commonT("apply")}</Button>

        <Button
          type="button"
          variant="outline"
          onClick={() => (window.location.href = "/school/accounts")}
        >
          {commonT("reset")}
        </Button>
      </div>
    </form>
  );
}
