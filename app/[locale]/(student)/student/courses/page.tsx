import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  BookOpen,
  Users,
  Calendar,
  Clock,
  MapPin,
  User,
  Eye,
  TrendingUp,
} from "lucide-react";
import { getStudentEnrollments } from "@/app/[locale]/(student)/student/actions";
import { formatDate } from "@/lib/timezone";
import { getTranslations } from "next-intl/server";
import Link from "next/link";

export default async function StudentCoursesPage() {
  const t = await getTranslations("StudentCourses");
  const coursesData = await getStudentEnrollments();

  if (!coursesData) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Student Courses</CardTitle>
        </CardHeader>
        <CardContent>
          Your student profile is not linked yet. Please contact your school
          admin.
        </CardContent>
      </Card>
    );
  }

  const { enrollments, timeZone } = coursesData;

  const activeEnrollments = enrollments.filter((e) => e.status === "ACTIVE");
  const completedEnrollments = enrollments.filter(
    (e) => e.status === "COMPLETED",
  );
  const droppedEnrollments = enrollments.filter((e) => e.status === "DROPPED");

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Active Courses
            </CardTitle>
            <BookOpen className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{activeEnrollments.length}</div>
            <p className="text-xs text-muted-foreground">Currently enrolled</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Completed</CardTitle>
            <Users className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {completedEnrollments.length}
            </div>
            <p className="text-xs text-muted-foreground">
              Successfully completed
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Courses</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{enrollments.length}</div>
            <p className="text-xs text-muted-foreground">
              All time enrollments
            </p>
          </CardContent>
        </Card>
      </div>

      {/* Active Courses */}
      {activeEnrollments.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <BookOpen className="h-5 w-5" />
              Active Courses
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2">
              {activeEnrollments.map((enrollment) => (
                <div
                  key={enrollment.id}
                  className="p-4 rounded-lg border space-y-4"
                >
                  <div className="flex items-start justify-between">
                    <div>
                      <h3 className="font-semibold text-lg">
                        {enrollment.section.class.name}
                      </h3>
                      <p className="text-sm text-muted-foreground">
                        {enrollment.section.name}
                      </p>
                    </div>
                    <Badge variant="default">Active</Badge>
                  </div>

                  <div className="space-y-2">
                    <div className="flex items-center gap-2 text-sm">
                      <User className="h-4 w-4 text-muted-foreground" />
                      <span className="font-medium">Instructor(s):</span>
                    </div>
                    <div className="flex flex-wrap gap-2 ml-6">
                      {enrollment.section.staffMappings.map((mapping) => (
                        <Badge
                          key={mapping.staff.id}
                          variant="default"
                          className="text-xs"
                        >
                          {mapping.staff.name}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-4 text-sm">
                    <div className="flex items-center gap-2">
                      <Calendar className="h-4 w-4 text-muted-foreground" />
                      <span>
                        Enrolled: {formatDate(enrollment.enrolledAt, timeZone)}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin className="h-4 w-4 text-muted-foreground" />
                      <span>Room: {enrollment.section.room || "-"}</span>
                    </div>
                  </div>

                  <div className="flex gap-2">
                    <Link href={`/student/sections/${enrollment.sectionId}`}>
                      <Button variant="outline" size="sm">
                        <Eye className="h-4 w-4 mr-1" />
                        View Details
                      </Button>
                    </Link>
                    <Link href={`/student/timetable`}>
                      <Button variant="outline" size="sm">
                        <Clock className="h-4 w-4 mr-1" />
                        View Schedule
                      </Button>
                    </Link>
                    <Link href={`/student/results`}>
                      <Button variant="outline" size="sm">
                        <TrendingUp className="h-4 w-4 mr-1" />
                        View Progress
                      </Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Completed Courses */}
      {completedEnrollments.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users className="h-5 w-5" />
              Completed Courses
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {completedEnrollments.map((enrollment) => (
                <div
                  key={enrollment.id}
                  className="flex items-center justify-between p-3 rounded-lg border"
                >
                  <div>
                    <div className="font-medium">
                      {enrollment.section.class.name}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {enrollment.section.name}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      Completed: {formatDate(enrollment.updatedAt, timeZone)}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant="default">Completed</Badge>
                    <Link href={`/student/results`}>
                      <Button variant="outline" size="sm">
                        View Results
                      </Button>
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* Dropped Courses */}
      {droppedEnrollments.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Calendar className="h-5 w-5" />
              Dropped Courses
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              {droppedEnrollments.map((enrollment) => (
                <div
                  key={enrollment.id}
                  className="flex items-center justify-between p-3 rounded-lg border opacity-60"
                >
                  <div>
                    <div className="font-medium">
                      {enrollment.section.class.name}
                    </div>
                    <div className="text-sm text-muted-foreground">
                      {enrollment.section.name}
                    </div>
                    <div className="text-xs text-muted-foreground mt-1">
                      Dropped: {formatDate(enrollment.updatedAt, timeZone)}
                    </div>
                  </div>
                  <Badge variant="outline">Dropped</Badge>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {/* No Courses Message */}
      {enrollments.length === 0 && (
        <Card>
          <CardContent className="text-center py-8">
            <BookOpen className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
            <h3 className="text-lg font-semibold mb-2">No Courses Found</h3>
            <p className="text-muted-foreground">
              You haven&apos;t enrolled in any courses yet. Please contact your
              school admin for enrollment.
            </p>
          </CardContent>
        </Card>
      )}

      {/* Course Summary */}
      <Card id="course-summary">
        <CardHeader>
          <CardTitle>Course Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-3">
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold text-green-600">
                {activeEnrollments.length}
              </div>
              <div className="text-sm text-muted-foreground">
                Active Courses
              </div>
            </div>
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold text-blue-600">
                {completedEnrollments.length}
              </div>
              <div className="text-sm text-muted-foreground">
                Completed Courses
              </div>
            </div>
            <div className="text-center p-4 rounded-lg bg-muted/50">
              <div className="text-2xl font-bold text-orange-600">
                {droppedEnrollments.length}
              </div>
              <div className="text-sm text-muted-foreground">
                Dropped Courses
              </div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
