import Link from "next/link";
import { Sparkles } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function PlanFeatureUpsell({
  businessId,
  title,
  description,
  planHint,
  canViewBilling,
}: {
  businessId: string;
  title: string;
  description: string;
  planHint: string;
  canViewBilling: boolean;
}) {
  return (
    <Card className="mx-auto max-w-2xl">
      <CardHeader>
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
          <Sparkles aria-hidden="true" className="h-5 w-5" />
        </div>
        <CardTitle>{title}</CardTitle>
        <CardDescription>{description}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-sm text-slate-700">
          {planHint}
        </p>
        {canViewBilling ? (
          <Link
            href={`/app/${businessId}/settings/subscription`}
            className={buttonVariants({ size: "sm" })}
          >
            View plans &amp; upgrade
          </Link>
        ) : (
          <p className="text-xs text-slate-500">
            Ask your business owner (or a member with billing access) to review subscription options.
          </p>
        )}
      </CardContent>
    </Card>
  );
}
