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

export async function AccountTable({
  users,
  roleLabelByRole,
  timeZone,
  pagination,
  searchParams,
}: {
  users: Array<{
    id: string;
    name: string | null;
    email: string;
    role: UserRole;
    createdAt: Date;
    emailVerifiedAt: Date | null;
    isLinked: boolean;
  }>;
  roleLabelByRole: Record<UserRole, string>;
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
                  <Badge variant={user.emailVerifiedAt ? "default" : "outline"}>
                    {user.emailVerifiedAt
                      ? t("status.verified")
                      : t("status.pending")}
                  </Badge>
                </TableCell>
              </TableRow>
            ))}
            {users.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={5}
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
