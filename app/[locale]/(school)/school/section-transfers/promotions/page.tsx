import { getTranslations } from "next-intl/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { Link } from "@/i18n/navigation";

export default async function SectionPromotionsPage() {

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button asChild variant="outline" size="icon">
          <Link href="/school/section-transfers">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        </Button>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Promotion Wizard</h1>
          <p className="text-muted-foreground">Promote students from one level to the next.</p>
        </div>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Select Students and Target Section</CardTitle>
          <CardDescription>Choose the students you want to promote and select the target section.</CardDescription>
        </CardHeader>
        <CardContent>
          <div className="rounded-md border p-8 text-center text-muted-foreground">
            {/* TODO: Add Promotion Wizard Form here */}
            Promotion Wizard will be rendered here.
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
