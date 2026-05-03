import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Download,
  Calendar,
  FileText,
  DollarSign,
  Award,
  Clock,
  BookOpen,
} from "lucide-react";
import {
  getStudentEnrollments,
  getStudentFees,
  getStudentResults,
  getStudentTimetable,
} from "@/app/[locale]/(student)/student/actions";
import { formatDate } from "@/lib/timezone";
import { getTranslations } from "next-intl/server";

export default async function StudentDownloadsPage() {
  const t = await getTranslations("StudentDownloads");

  // Fetch all data needed for downloads
  const [enrollmentsData, feesData, resultsData, timetableData] =
    await Promise.all([
      getStudentEnrollments(),
      getStudentFees(),
      getStudentResults(),
      getStudentTimetable(),
    ]);

  if (!enrollmentsData || !feesData || !resultsData || !timetableData) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Student Downloads</CardTitle>
        </CardHeader>
        <CardContent>
          Your student profile is not linked yet. Please contact your school
          admin.
        </CardContent>
      </Card>
    );
  }

  const { enrollments, timeZone } = enrollmentsData;
  const { invoices } = feesData;
  const { progresses } = resultsData;
  const { timetables } = timetableData;

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Downloads</h1>
        <div className="text-sm text-muted-foreground">
          Timezone: {timeZone}
        </div>
      </div>

      {/* Download Categories */}
      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {/* Timetable Downloads */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Timetable
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-sm text-muted-foreground">
              Download your class schedules in various formats
            </div>
            <div className="space-y-2">
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Weekly Timetable PDF
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Monthly Schedule PDF
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Export to Calendar
              </Button>
            </div>
            <div className="text-xs text-muted-foreground">
              {timetables.length} classes scheduled
            </div>
          </CardContent>
        </Card>

        {/* Invoice Downloads */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <DollarSign className="h-5 w-5" />
              Invoices & Receipts
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-sm text-muted-foreground">
              Download your fee invoices and payment receipts
            </div>
            <div className="space-y-2 max-h-32 overflow-y-auto">
              {invoices.slice(0, 3).map((invoice) => (
                <div
                  key={invoice.id}
                  className="flex items-center justify-between p-2 border rounded"
                >
                  <div className="text-sm">
                    <div className="font-medium">
                      {invoice.enrollment?.section?.class?.name ?? "Course"}
                    </div>
                    <div className="text-muted-foreground">
                      ${Number(invoice.finalAmount).toFixed(2)}
                    </div>
                  </div>
                  <Button variant="outline" size="sm">
                    <Download className="h-3 w-3" />
                  </Button>
                </div>
              ))}
              {invoices.length > 3 && (
                <div className="text-xs text-muted-foreground text-center">
                  +{invoices.length - 3} more invoices
                </div>
              )}
            </div>
            <Button variant="outline" className="w-full justify-start">
              <Download className="h-4 w-4 mr-2" />
              Download All Invoices
            </Button>
          </CardContent>
        </Card>

        {/* Results Downloads */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Award className="h-5 w-5" />
              Report Cards
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-sm text-muted-foreground">
              Download your academic progress reports
            </div>
            <div className="space-y-2">
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Current Term Report
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Academic Transcript
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Progress Summary
              </Button>
            </div>
            <div className="text-xs text-muted-foreground">
              {progresses.length} courses with results
            </div>
          </CardContent>
        </Card>

        {/* Attendance Downloads */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Clock className="h-5 w-5" />
              Attendance Reports
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-sm text-muted-foreground">
              Download your attendance history and summaries
            </div>
            <div className="space-y-2">
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Monthly Attendance
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Yearly Summary
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Attendance Certificate
              </Button>
            </div>
          </CardContent>
        </Card>

        {/* Course Materials */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5" />
              Course Materials
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-sm text-muted-foreground">
              Download study materials and resources
            </div>
            <div className="space-y-2 max-h-32 overflow-y-auto">
              {enrollments.slice(0, 3).map((enrollment) => (
                <div
                  key={enrollment.id}
                  className="flex items-center justify-between p-2 border rounded"
                >
                  <div className="text-sm">
                    <div className="font-medium">
                      {enrollment.section.class.name}
                    </div>
                    <div className="text-muted-foreground">
                      {enrollment.section.name}
                    </div>
                  </div>
                  <Button variant="outline" size="sm">
                    <Download className="h-3 w-3" />
                  </Button>
                </div>
              ))}
              {enrollments.length > 3 && (
                <div className="text-xs text-muted-foreground text-center">
                  +{enrollments.length - 3} more courses
                </div>
              )}
            </div>
            <Button variant="outline" className="w-full justify-start">
              <Download className="h-4 w-4 mr-2" />
              Browse All Materials
            </Button>
          </CardContent>
        </Card>

        {/* Certificates */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <FileText className="h-5 w-5" />
              Certificates
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="text-sm text-muted-foreground">
              Download your achievement certificates
            </div>
            <div className="space-y-2">
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Enrollment Certificate
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Completion Certificate
              </Button>
              <Button variant="outline" className="w-full justify-start">
                <Download className="h-4 w-4 mr-2" />
                Excellence Awards
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Recent Downloads */}
      <Card>
        <CardHeader>
          <CardTitle>Available Documents</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            {/* Active Courses Documents */}
            <div>
              <h3 className="font-medium mb-3 flex items-center gap-2">
                <BookOpen className="h-4 w-4" />
                Course Documents ({enrollments.length})
              </h3>
              <div className="grid gap-2">
                {enrollments.map((enrollment) => (
                  <div
                    key={enrollment.id}
                    className="flex items-center justify-between p-3 border rounded-lg"
                  >
                    <div>
                      <div className="font-medium">
                        {enrollment.section.class.name}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        {enrollment.section.name} • Enrolled{" "}
                        {formatDate(enrollment.enrolledAt, timeZone)}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm">
                        <Download className="h-4 w-4 mr-2" />
                        Syllabus
                      </Button>
                      <Button variant="outline" size="sm">
                        <Download className="h-4 w-4 mr-2" />
                        Materials
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Financial Documents */}
            <div>
              <h3 className="font-medium mb-3 flex items-center gap-2">
                <DollarSign className="h-4 w-4" />
                Financial Documents ({invoices.length})
              </h3>
              <div className="grid gap-2">
                {invoices.map((invoice) => (
                  <div
                    key={invoice.id}
                    className="flex items-center justify-between p-3 border rounded-lg"
                  >
                    <div>
                      <div className="font-medium">
                        {invoice.enrollment?.section?.class?.name ?? "Course"}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        Invoice #{invoice.id.slice(-8)} • $
                        {Number(invoice.finalAmount).toFixed(2)} •
                        <Badge
                          variant={
                            invoice.status === "PAID" ? "default" : "outline"
                          }
                          className="ml-1"
                        >
                          {invoice.status}
                        </Badge>
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Created: {formatDate(invoice.createdAt, timeZone)}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm">
                        <Download className="h-4 w-4 mr-2" />
                        Invoice
                      </Button>
                      {invoice.status === "PAID" && (
                        <Button variant="outline" size="sm">
                          <Download className="h-4 w-4 mr-2" />
                          Receipt
                        </Button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Academic Documents */}
            <div>
              <h3 className="font-medium mb-3 flex items-center gap-2">
                <Award className="h-4 w-4" />
                Academic Documents ({progresses.length})
              </h3>
              <div className="grid gap-2">
                {progresses.map((progress) => (
                  <div
                    key={progress.id}
                    className="flex items-center justify-between p-3 border rounded-lg"
                  >
                    <div>
                      <div className="font-medium">
                        {progress.enrollment.section.class.name}
                      </div>
                      <div className="text-sm text-muted-foreground">
                        Progress: {progress.progress.toFixed(1)}% •
                        {progress.remark
                          ? ` ${progress.remark}`
                          : " No remarks"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        Last updated: {formatDate(progress.updatedAt, timeZone)}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <Button variant="outline" size="sm">
                        <Download className="h-4 w-4 mr-2" />
                        Report
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Download Statistics */}
      <Card>
        <CardHeader>
          <CardTitle>Download Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-4">
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold">{enrollments.length}</div>
              <div className="text-sm text-muted-foreground">
                Active Courses
              </div>
            </div>
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold">{invoices.length}</div>
              <div className="text-sm text-muted-foreground">Invoices</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold">{progresses.length}</div>
              <div className="text-sm text-muted-foreground">
                Progress Reports
              </div>
            </div>
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold">{timetables.length}</div>
              <div className="text-sm text-muted-foreground">
                Schedule Items
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
