import { Card, CardContent } from "@/components/ui/card";
import { PageHeader } from "@/components/shared/page-header";
import { UserRole } from "@/app/generated/prisma/enums";
import { resolveEffectiveTimeZone } from "@/lib/time-zone";
import { getTranslations } from "next-intl/server";
import { AccountFilters } from "@/components/accounts/account-filters";
import { paginateUserAccount, type UserTableFilters } from "./actions";
import {
  parseTextParam,
  parseDateRangeParams,
  parseTableFilterEnumParam,
  parseTableFilterParam,
} from "@/lib/table-filters";
import { parsePageParam } from "@/lib/pagination";
import { AccountTable } from "@/components/accounts/account-table";
import { getServerAuth } from "@/auth";

interface SchoolAccountsPageProps {
  searchParams?: Promise<{
    page?: string;
    q?: string;
    role?: string;
    status?: string;
    createdFrom?: string;
    createdTo?: string;
  }>;
}

export default async function SchoolAccountsPage({
  searchParams,
}: SchoolAccountsPageProps) {
  const session = await getServerAuth();
  const t = await getTranslations("SchoolAccounts");
  const timeZone = resolveEffectiveTimeZone(session?.user.timeZone);
  const params = await searchParams;
  // Parse page and filter parameters
  const page = parsePageParam(params?.page);
  const searchQuery = parseTextParam(params?.q);
  const roleFilter = parseTableFilterEnumParam(
    params?.role,
    Object.values(UserRole),
  );
  const statusFilter = parseTableFilterParam(params?.status);
  const { from: createdFrom, to: createdTo } = parseDateRangeParams({
    from: params?.createdFrom,
    to: params?.createdTo,
  });

  // Build filters object
  const filters: UserTableFilters = {
    q: searchQuery,
    role: roleFilter,
    status: statusFilter as "verified" | "pending" | undefined,
    createdFrom,
    createdTo,
  };

  // Get paginated users
  const usersResult = await paginateUserAccount({ page, filters });

  const roleLabelByRole: Record<UserRole, string> = {
    SUPER_ADMIN: t("roleLabels.superAdmin"),
    SCHOOL_SUPER_ADMIN: t("roleLabels.schoolSuperAdmin"),
    SCHOOL_ADMIN: t("roleLabels.schoolAdmin"),
    TEACHER: t("roleLabels.teacher"),
    STUDENT: t("roleLabels.student"),
  };

  return (
    <div className="space-y-6">
      <PageHeader title={t("title")} description={t("description")} />

      <Card>
        <CardContent className="pt-6">
          <AccountFilters
            q={searchQuery}
            role={roleFilter}
            status={statusFilter}
            createdFrom={
              createdFrom ? createdFrom.toISOString().split("T")[0] : undefined
            }
            createdTo={
              createdTo ? createdTo.toISOString().split("T")[0] : undefined
            }
            currentUserRole={session?.user?.role}
          />
        </CardContent>
      </Card>

      <AccountTable
        users={usersResult.items}
        roleLabelByRole={roleLabelByRole}
        actorRole={session?.user?.role}
        timeZone={timeZone}
        pagination={{
          page: usersResult.page,
          totalPages: usersResult.totalPages,
          totalCount: usersResult.totalCount,
          pageSize: usersResult.pageSize,
        }}
        searchParams={params}
      />
    </div>
  );
}
