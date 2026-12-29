import type { Metadata } from "next";
import { Megaphone } from "lucide-react";
import { MarketingGenerator } from "@/components/ai/marketing-generator";
import { PlanFeatureUpsell } from "@/components/billing/plan-feature-upsell";
import { EmptyState } from "@/components/ui/empty-state";
import { getAiPublicStatus } from "@/lib/ai/config";
import { resolveDefaultAiLanguage } from "@/lib/ai/options";
import { listActiveProducts } from "@/lib/ai/tools";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { getEffectivePlan, planHasFeature } from "@/lib/billing/plans";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AI Marketing Assistant" };

export default async function MarketingPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);

  if (!access.can("ai.use")) {
    return (
      <EmptyState
        title="AI Marketing unavailable"
        description="Your role does not include permission to use AI tools in this workspace."
      />
    );
  }

  const effective = await getEffectivePlan(user.id, businessId);
  const entitled =
    Boolean(effective?.isEffective) &&
    planHasFeature(effective?.plan ?? null, "advanced_ai");

  const aiStatus = getAiPublicStatus();
  const defaultLanguage = resolveDefaultAiLanguage(access.business.language, user.locale);
  const products = entitled ? await listActiveProducts(user.id, access) : [];

  return (
    <div className="space-y-6">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">
          <Megaphone aria-hidden="true" className="h-3.5 w-3.5" />
          AI Marketing
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
          AI Marketing Assistant
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
          Create ready-to-edit social captions, product descriptions, promotional announcements, WhatsApp
          messages, special offers, launch announcements, and customer follow-ups in English, Kinyarwanda,
          French, or Kiswahili. Nothing is sent automatically.
        </p>
      </div>

      {!entitled ? (
        <PlanFeatureUpsell
          businessId={businessId}
          title="AI Marketing requires advanced AI features"
          description="Marketing captions, promotional content, and AI task automation are advanced AI features and are not included in your current plan."
          planHint="Included with the Premium plan (uses your monthly AI message quota)."
          canViewBilling={access.can("billing.view")}
        />
      ) : (
        <MarketingGenerator
          businessId={businessId}
          businessName={access.business.name}
          currency={access.business.currency.trim()}
          defaultLanguage={defaultLanguage}
          aiStatus={aiStatus}
          products={products}
        />
      )}
    </div>
  );
}
