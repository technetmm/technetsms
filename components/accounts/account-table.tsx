import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { UserRole } from "@/app/generated/prisma/enums";
import { formatUserDateTime } from "@/lib/formatter";
import { TablePagination } from "@/components/shared/table-pagination";
import { getLocale, getTranslations } from "next-intl/server";
import { AccountSecurityActions } from "@/components/accounts/account-security-actions";

export async function AccountTable({
  users,
  roleLabelByRole,
  actorRole,
  timeZone,
  pagination,
  searchParams,
}: {
  users: Array<{
    id: string;
    name: string | null;
    email: string;
    role: UserRole;
    isActive: boolean;
    createdAt: Date;
    emailVerifiedAt: Date | null;
    isLinked: boolean;
  }>;
  roleLabelByRole: Record<UserRole, string>;
  actorRole?: UserRole;
  timeZone: string;
  pagination: {
    page: number;
    totalPages: number;
    totalCount: number;
    pageSize: number;
  };
  searchParams?: Record<string, string | string[] | undefined>;
}) {
  const [t, locale] = await Promise.all([
    getTranslations("SchoolAccounts"),
    getLocale(),
  ]);

  const showActionsColumn =
    actorRole === UserRole.SUPER_ADMIN ||
    actorRole === UserRole.SCHOOL_SUPER_ADMIN;

  return (
    <div className="space-y-4">
      <div className="rounded-lg border bg-background">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{t("columns.name")}</TableHead>
              <TableHead>{t("columns.email")}</TableHead>
              <TableHead>{t("columns.role")}</TableHead>
              <TableHead>{t("columns.created")}</TableHead>
              <TableHead>{t("columns.status")}</TableHead>
              {showActionsColumn ? (
                <TableHead className="text-right">
                  {t("columns.actions")}
                </TableHead>
              ) : null}
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.map((user) => (
              <TableRow key={user.id}>
                <TableCell className="font-medium">
                  {user.name ?? t("unnamedUser")}
                </TableCell>
                <TableCell>{user.email}</TableCell>
                <TableCell>{roleLabelByRole[user.role]}</TableCell>
                <TableCell>
                  {formatUserDateTime(user.createdAt, locale, timeZone)}
                </TableCell>
                <TableCell>
                  <div className="flex flex-wrap gap-2">
                    <Badge variant={user.emailVerifiedAt ? "default" : "outline"}>
                      {user.emailVerifiedAt
                        ? t("status.verified")
                        : t("status.pending")}
                    </Badge>
                    <Badge
                      variant="outline"
                      className={
                        user.isActive
                          ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                          : "border-destructive/30 bg-destructive/10 text-destructive"
                      }
                    >
                      {user.isActive
                        ? t("status.enabled")
                        : t("status.disabled")}
                    </Badge>
                  </div>
                </TableCell>
                {showActionsColumn ? (
                  <TableCell className="text-right">
                    <AccountSecurityActions
                      targetUserId={user.id}
                      actorRole={actorRole as UserRole}
                      targetRole={user.role}
                      targetIsActive={user.isActive}
                    />
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
            {users.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={showActionsColumn ? 6 : 5}
                  className="py-10 text-center text-sm text-muted-foreground"
                >
                  {t("empty")}
                </TableCell>
              </TableRow>
            ) : null}
          </TableBody>
        </Table>
      </div>
      <TablePagination
        pagination={{
          ...pagination,
          items: users,
        }}
        pathname="/school/accounts"
        searchParams={searchParams}
      />
    </div>
  );
}
