import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  DollarSign,
  Calendar,
  Download,
  CreditCard,
  AlertCircle,
  CheckCircle,
} from "lucide-react";
import { getStudentFees } from "@/app/[locale]/(student)/student/actions";
import { formatDate } from "@/lib/timezone";
import { getTranslations } from "next-intl/server";
import { formatMoney } from "@/lib/formatter";
import Link from "next/link";
import { ScrollToTopButton } from "@/components/shared/scroll-to-top";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";

export default async function StudentFeesPage() {
  const t = await getTranslations("StudentFees");
  const feesData = await getStudentFees();

  if (!feesData) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Student Fees</CardTitle>
        </CardHeader>
        <CardContent>
          Your student profile is not linked yet. Please contact your school
          admin.
        </CardContent>
      </Card>
    );
  }

  const { invoices, timeZone, currency } = feesData;

  // Calculate statistics
  const totalInvoices = invoices.length;
  const paidInvoices = invoices.filter((inv) => inv.status === "PAID").length;
  const unpaidInvoices = invoices.filter(
    (inv) => inv.status === "UNPAID",
  ).length;
  const partialInvoices = invoices.filter(
    (inv) => inv.status === "PARTIAL",
  ).length;

  const totalAmount = invoices.reduce(
    (sum, inv) => sum + Number(inv.finalAmount),
    0,
  );
  const paidAmount = invoices.reduce(
    (sum, inv) => sum + Number(inv.paidAmount),
    0,
  );
  const remainingAmount = totalAmount - paidAmount;

  const getStatusColor = (status: string) => {
    switch (status) {
      case "PAID":
        return "bg-green-100 text-green-800 border-green-200";
      case "PARTIAL":
        return "bg-yellow-100 text-yellow-800 border-yellow-200";
      case "UNPAID":
        return "bg-red-100 text-red-800 border-red-200";
      default:
        return "bg-gray-100 text-gray-800 border-gray-200";
    }
  };

  const getStatusIcon = (status: string) => {
    switch (status) {
      case "PAID":
        return <CheckCircle className="h-4 w-4 text-green-600" />;
      case "PARTIAL":
        return <AlertCircle className="h-4 w-4 text-yellow-600" />;
      case "UNPAID":
        return <AlertCircle className="h-4 w-4 text-red-600" />;
      default:
        return null;
    }
  };

  const getPaymentProgress = (invoice: any) => {
    const progress =
      (Number(invoice.paidAmount) / Number(invoice.finalAmount)) * 100;
    return Math.min(progress, 100);
  };

  const isOverdue = (dueDate: Date) => {
    return new Date() > dueDate;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <div className="text-sm text-muted-foreground">
          Timezone: {timeZone}
        </div>
      </div>

      {/* Financial Summary */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Billed</CardTitle>
            <DollarSign className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {formatMoney(totalAmount, currency)}
            </div>
            <p className="text-xs text-muted-foreground">Across all invoices</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Amount Paid</CardTitle>
            <CheckCircle className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {formatMoney(paidAmount, currency)}
            </div>
            <p className="text-xs text-muted-foreground">Successfully paid</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Remaining Balance
            </CardTitle>
            <AlertCircle className="h-4 w-4 text-red-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-red-600">
              {formatMoney(Number(remainingAmount), currency)}
            </div>
            <p className="text-xs text-muted-foreground">Pending payment</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Payment Progress
            </CardTitle>
            <CreditCard className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {totalAmount > 0
                ? Math.round((paidAmount / totalAmount) * 100)
                : 0}
              %
            </div>
            <p className="text-xs text-muted-foreground">Of total amount</p>
          </CardContent>
        </Card>
      </div>

      {/* Invoice Status Overview */}
      <Card>
        <CardHeader>
          <CardTitle>Invoice Status Overview</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-4">
            <div className="text-center p-4 rounded-lg bg-green-50 border border-green-200">
              <div className="text-2xl font-bold text-green-600">
                {paidInvoices}
              </div>
              <div className="text-sm text-green-700">Paid</div>
              <div className="text-xs text-green-600 mt-1">Fully settled</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-yellow-50 border border-yellow-200">
              <div className="text-2xl font-bold text-yellow-600">
                {partialInvoices}
              </div>
              <div className="text-sm text-yellow-700">Partial</div>
              <div className="text-xs text-yellow-600 mt-1">Partially paid</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-red-50 border border-red-200">
              <div className="text-2xl font-bold text-red-600">
                {unpaidInvoices}
              </div>
              <div className="text-sm text-red-700">Unpaid</div>
              <div className="text-xs text-red-600 mt-1">Pending payment</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-gray-50 border border-gray-200">
              <div className="text-2xl font-bold text-gray-600">
                {totalInvoices}
              </div>
              <div className="text-sm text-gray-700">Total</div>
              <div className="text-xs text-gray-600 mt-1">All invoices</div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Payment Summary */}
      <Card>
        <CardHeader>
          <CardTitle>Payment Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span>Total Invoices:</span>
                  <span className="font-medium">{totalInvoices}</span>
                </div>
                <div className="flex justify-between">
                  <span>Total Amount:</span>
                  <span className="font-medium">
                    {formatMoney(totalAmount, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Total Paid:</span>
                  <span className="font-medium text-green-600">
                    {formatMoney(paidAmount, currency)}
                  </span>
                </div>
              </div>
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span>Unpaid Amount:</span>
                  <span className="font-medium text-red-600">
                    {formatMoney(remainingAmount, currency)}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Payment Rate:</span>
                  <span className="font-medium">
                    {totalAmount > 0
                      ? Math.round((paidAmount / totalAmount) * 100)
                      : 0}
                    %
                  </span>
                </div>
                <div className="flex justify-between">
                  <span>Overdue Invoices:</span>
                  <span className="font-medium text-red-600">
                    {
                      invoices.filter(
                        (inv) =>
                          inv.status !== "PAID" && isOverdue(inv.dueDate),
                      ).length
                    }
                  </span>
                </div>
              </div>
            </div>

            {/* Overall Progress */}
            {totalAmount > 0 && (
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Overall Payment Progress</span>
                  <span>{Math.round((paidAmount / totalAmount) * 100)}%</span>
                </div>
                <Progress
                  value={(paidAmount / totalAmount) * 100}
                  className="h-3"
                />
              </div>
            )}
          </div>
        </CardContent>
      </Card>

      {/* Invoices List */}
      <Card>
        <CardHeader>
          <CardTitle>Invoice History</CardTitle>
        </CardHeader>
        <CardContent>
          {invoices.length === 0 ? (
            <div className="text-center py-8">
              <DollarSign className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">No Invoices Found</h3>
              <p className="text-muted-foreground">
                You don&apos;t have any invoices yet. They will appear here when
                generated.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {invoices.map((invoice) => {
                const progress = getPaymentProgress(invoice);
                const overdue =
                  invoice.status !== "PAID" && isOverdue(invoice.dueDate);

                return (
                  <div
                    key={invoice.id}
                    className={`p-4 rounded-lg border space-y-4 ${
                      overdue ? "border-red-200 bg-red-50" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="font-semibold text-lg">
                          {invoice.enrollment?.section?.class?.name ?? "Course"}
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          {invoice.enrollment?.section?.name ?? "Section"}
                        </p>
                        <div className="flex items-center gap-2 mt-2">
                          <Calendar className="h-4 w-4 text-muted-foreground" />
                          <span className="text-sm">
                            Due: {formatDate(invoice.dueDate, timeZone)}
                          </span>
                          {overdue && (
                            <Badge
                              variant="default"
                              className="text-xs bg-red-100 text-red-800"
                            >
                              Overdue
                            </Badge>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {getStatusIcon(invoice.status)}
                        <Badge className={getStatusColor(invoice.status)}>
                          {invoice.status}
                        </Badge>
                      </div>
                    </div>

                    <div className="grid gap-4 md:grid-cols-2">
                      <div className="space-y-2">
                        <div className="flex justify-between">
                          <span className="text-sm">Original Amount:</span>
                          <span className="font-medium">
                            {formatMoney(
                              Number(invoice.originalAmount),
                              currency,
                            )}
                          </span>
                        </div>
                        {Number(invoice.discount) > 0 && (
                          <div className="flex justify-between">
                            <span className="text-sm">Discount:</span>
                            <span className="font-medium text-green-600">
                              -{formatMoney(Number(invoice.discount), currency)}
                            </span>
                          </div>
                        )}
                        <div className="flex justify-between font-semibold">
                          <span className="text-sm">Final Amount:</span>
                          <span>
                            {formatMoney(Number(invoice.finalAmount), currency)}
                          </span>
                        </div>
                      </div>
                      <div className="space-y-2">
                        <div className="flex justify-between">
                          <span className="text-sm">Amount Paid:</span>
                          <span className="font-medium text-green-600">
                            {formatMoney(Number(invoice.paidAmount), currency)}
                          </span>
                        </div>
                        <div className="flex justify-between font-semibold">
                          <span className="text-sm">Remaining:</span>
                          <span className="text-red-600">
                            {formatMoney(
                              Number(invoice.finalAmount) -
                                Number(invoice.paidAmount),
                              currency,
                            )}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Payment Progress */}
                    {invoice.status !== "PAID" && (
                      <div className="space-y-2">
                        <div className="flex justify-between text-sm">
                          <span>Payment Progress</span>
                          <span>{progress.toFixed(1)}%</span>
                        </div>
                        <Progress value={progress} className="h-2" />
                      </div>
                    )}

                    {/* Payment History */}
                    {invoice.payments.length > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-sm font-medium">Payment History</h4>
                        <div className="space-y-1">
                          {invoice.payments.map((payment) => (
                            <div
                              key={payment.id}
                              className="flex justify-between text-sm p-2 bg-muted/50 rounded"
                            >
                              <div>
                                <span className="font-medium">
                                  {formatMoney(
                                    Number(payment.amount),
                                    currency,
                                  )}
                                </span>
                                <span className="text-muted-foreground ml-2">
                                  via {payment.method}
                                </span>
                              </div>
                              <span className="text-muted-foreground">
                                {formatDate(payment.createdAt, timeZone)}
                              </span>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    <div className="flex items-center justify-between">
                      <div className="text-xs text-muted-foreground">
                        Created: {formatDate(invoice.createdAt, timeZone)}
                      </div>
                      <div className="flex gap-2">
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant={"outline"}>
                              Download Receipt
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem asChild>
                              <Link
                                href={`/en/student/invoices/${invoice.id}/pdf?receipt=1`}
                              >
                                English (en)
                              </Link>
                            </DropdownMenuItem>
                            <DropdownMenuItem asChild>
                              <Link
                                href={`/my/student/invoices/${invoice.id}/pdf?receipt=1`}
                              >
                                Myanmar (my)
                              </Link>
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                        {invoice.status !== "PAID" && (
                          <Button size="sm">
                            <CreditCard className="h-4 w-4 mr-2" />
                            Pay Now
                          </Button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      <ScrollToTopButton />
    </div>
  );
}
