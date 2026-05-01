import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Progress } from "@/components/ui/progress";
import {
  TrendingUp,
  TrendingDown,
  Award,
  BookOpen,
  Calendar,
  Download,
} from "lucide-react";
import { getStudentResults } from "@/app/[locale]/(student)/student/actions";
import { formatDate } from "@/lib/timezone";
import { getTranslations } from "next-intl/server";

export default async function StudentResultsPage() {
  const t = await getTranslations("StudentResults");
  const resultsData = await getStudentResults();

  if (!resultsData) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Student Results</CardTitle>
        </CardHeader>
        <CardContent>
          Your student profile is not linked yet. Please contact your school
          admin.
        </CardContent>
      </Card>
    );
  }

  const { progresses, timeZone } = resultsData;

  // Calculate statistics
  const totalCourses = progresses.length;
  const averageProgress =
    totalCourses > 0
      ? progresses.reduce((sum, p) => sum + p.progress, 0) / totalCourses
      : 0;

  const excellentCourses = progresses.filter((p) => p.progress >= 90).length;
  const goodCourses = progresses.filter(
    (p) => p.progress >= 70 && p.progress < 90,
  ).length;
  const averageCourses = progresses.filter(
    (p) => p.progress >= 50 && p.progress < 70,
  ).length;
  const needsImprovementCourses = progresses.filter(
    (p) => p.progress < 50,
  ).length;

  const getGradeColor = (progress: number) => {
    if (progress >= 90) return "text-green-600";
    if (progress >= 70) return "text-blue-600";
    if (progress >= 50) return "text-yellow-600";
    return "text-red-600";
  };

  const getGradeBadge = (progress: number) => {
    if (progress >= 90)
      return { label: "Excellent", variant: "default" as const };
    if (progress >= 70) return { label: "Good", variant: "default" as const };
    if (progress >= 50)
      return { label: "Average", variant: "outline" as const };
    return { label: "Needs Improvement", variant: "outline" as const };
  };

  const getProgressIcon = (progress: number) => {
    if (progress >= 70)
      return <TrendingUp className="h-4 w-4 text-green-600" />;
    return <TrendingDown className="h-4 w-4 text-red-600" />;
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">{t("title")}</h1>
        <div className="flex items-center gap-2">
          <Button variant="outline" size="sm">
            <Download className="h-4 w-4 mr-2" />
            Download Report
          </Button>
          <div className="text-sm text-muted-foreground">
            Timezone: {timeZone}
          </div>
        </div>
      </div>

      {/* Overall Performance Stats */}
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Average Progress
            </CardTitle>
            <Award className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">
              {averageProgress.toFixed(1)}%
            </div>
            <p className="text-xs text-muted-foreground">Across all courses</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Excellent Performance
            </CardTitle>
            <TrendingUp className="h-4 w-4 text-green-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-green-600">
              {excellentCourses}
            </div>
            <p className="text-xs text-muted-foreground">90% and above</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Good Performance
            </CardTitle>
            <BookOpen className="h-4 w-4 text-blue-600" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-blue-600">
              {goodCourses}
            </div>
            <p className="text-xs text-muted-foreground">70-89% range</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Total Courses</CardTitle>
            <Calendar className="h-4 w-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{totalCourses}</div>
            <p className="text-xs text-muted-foreground">Enrolled courses</p>
          </CardContent>
        </Card>
      </div>

      {/* Performance Distribution */}
      <Card>
        <CardHeader>
          <CardTitle>Performance Distribution</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="space-y-4">
            <div className="grid gap-4 md:grid-cols-2">
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Excellent (90%+)</span>
                  <span className="font-medium">
                    {excellentCourses} courses
                  </span>
                </div>
                <Progress
                  value={
                    totalCourses > 0
                      ? (excellentCourses / totalCourses) * 100
                      : 0
                  }
                  className="h-2"
                />
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Good (70-89%)</span>
                  <span className="font-medium">{goodCourses} courses</span>
                </div>
                <Progress
                  value={
                    totalCourses > 0 ? (goodCourses / totalCourses) * 100 : 0
                  }
                  className="h-2"
                />
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Average (50-69%)</span>
                  <span className="font-medium">{averageCourses} courses</span>
                </div>
                <Progress
                  value={
                    totalCourses > 0 ? (averageCourses / totalCourses) * 100 : 0
                  }
                  className="h-2"
                />
              </div>
              <div className="space-y-2">
                <div className="flex justify-between text-sm">
                  <span>Needs Improvement (&lt;50%)</span>
                  <span className="font-medium">
                    {needsImprovementCourses} courses
                  </span>
                </div>
                <Progress
                  value={
                    totalCourses > 0
                      ? (needsImprovementCourses / totalCourses) * 100
                      : 0
                  }
                  className="h-2"
                />
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Course Results */}
      <Card>
        <CardHeader>
          <CardTitle>Course Results</CardTitle>
        </CardHeader>
        <CardContent>
          {progresses.length === 0 ? (
            <div className="text-center py-8">
              <Award className="h-12 w-12 text-muted-foreground mx-auto mb-4" />
              <h3 className="text-lg font-semibold mb-2">
                No Results Available
              </h3>
              <p className="text-muted-foreground">
                Your results will appear here once they are published by your
                instructors.
              </p>
            </div>
          ) : (
            <div className="space-y-4">
              {progresses.map((progress) => {
                const grade = getGradeBadge(progress.progress);
                return (
                  <div
                    key={progress.id}
                    className="p-4 rounded-lg border space-y-4"
                  >
                    <div className="flex items-start justify-between">
                      <div>
                        <h3 className="font-semibold text-lg">
                          {progress.enrollment.section.class.name}
                        </h3>
                        <p className="text-sm text-muted-foreground">
                          {progress.enrollment.section.name}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        {getProgressIcon(progress.progress)}
                        <Badge variant={grade.variant}>{grade.label}</Badge>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-sm font-medium">Progress</span>
                        <span
                          className={`text-lg font-bold ${getGradeColor(progress.progress)}`}
                        >
                          {progress.progress.toFixed(1)}%
                        </span>
                      </div>
                      <Progress value={progress.progress} className="h-2" />
                    </div>

                    {progress.remark && (
                      <div className="bg-muted/50 p-3 rounded-lg">
                        <p className="text-sm">
                          <span className="font-medium">
                            Instructor Feedback:
                          </span>{" "}
                          {progress.remark}
                        </p>
                      </div>
                    )}

                    <div className="flex items-center justify-between text-sm text-muted-foreground">
                      <span>
                        Last Updated: {formatDate(progress.updatedAt, timeZone)}
                      </span>
                      <div className="flex gap-2">
                        <Button variant="outline" size="sm">
                          View Details
                        </Button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Performance Trends */}
      <Card>
        <CardHeader>
          <CardTitle>Performance Summary</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-4">
            <div className="text-center p-4 rounded-lg bg-green-50 border border-green-200">
              <div className="text-2xl font-bold text-green-600">
                {excellentCourses}
              </div>
              <div className="text-sm text-green-700">Excellent</div>
              <div className="text-xs text-green-600 mt-1">90% and above</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-blue-50 border border-blue-200">
              <div className="text-2xl font-bold text-blue-600">
                {goodCourses}
              </div>
              <div className="text-sm text-blue-700">Good</div>
              <div className="text-xs text-blue-600 mt-1">70-89% range</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-yellow-50 border border-yellow-200">
              <div className="text-2xl font-bold text-yellow-600">
                {averageCourses}
              </div>
              <div className="text-sm text-yellow-700">Average</div>
              <div className="text-xs text-yellow-600 mt-1">50-69% range</div>
            </div>
            <div className="text-center p-4 rounded-lg bg-red-50 border border-red-200">
              <div className="text-2xl font-bold text-red-600">
                {needsImprovementCourses}
              </div>
              <div className="text-sm text-red-700">Needs Work</div>
              <div className="text-xs text-red-600 mt-1">Below 50%</div>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
