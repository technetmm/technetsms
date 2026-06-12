import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default async function StudentTransfersPage() {

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Transfer History</CardTitle>
          <CardDescription>A record of all section transfers for this student.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border p-8 text-center text-muted-foreground">
            {/* TODO: Add DataTable for Student's Section Transfers here */}
            Student Transfer History DataTable will be rendered here.
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
