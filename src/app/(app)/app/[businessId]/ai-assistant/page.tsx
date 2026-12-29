import type { Metadata } from "next";
import Link from "next/link";
import { Bot } from "lucide-react";
import { AssistantChat } from "@/components/ai/assistant-chat";
import { PlanFeatureUpsell } from "@/components/billing/plan-feature-upsell";
import { EmptyState } from "@/components/ui/empty-state";
import { getAiPublicStatus } from "@/lib/ai/config";
import { getConversationDetail, listConversations } from "@/lib/ai/conversations";
import { resolveDefaultAiLanguage } from "@/lib/ai/options";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { getEffectivePlan, getBusinessAiUsage, planLimit } from "@/lib/billing/plans";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "AI Assistant" };

export default async function AiAssistantPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);

  if (!access.can("ai.use")) {
    return (
      <EmptyState
        title="AI Assistant unavailable"
        description="Your role does not include permission to use AI tools in this workspace."
      />
    );
  }

  const effective = await getEffectivePlan(user.id, businessId);
  if (!effective || !effective.isEffective) {
    return (
      <PlanFeatureUpsell
        businessId={businessId}
        title="AI tools require an active subscription"
        description="This workspace does not currently have an effective active or trialing plan, so AI usage is paused."
        planHint="Activate or choose a plan in Subscription settings to resume AI tools."
        canViewBilling={access.can("billing.view")}
      />
    );
  }

  const aiLimit = planLimit(effective.plan, "max_ai_messages_per_month");
  const aiUsed = await getBusinessAiUsage(user.id, businessId);
  const aiStatus = getAiPublicStatus();
  const defaultLanguage = resolveDefaultAiLanguage(access.business.language, user.locale);
  const conversations = await listConversations(user.id, businessId);
  const initialDetail = conversations[0]
    ? await getConversationDetail(user.id, businessId, conversations[0].id)
    : null;

  return (
    <div className="space-y-6">
      <div>
        <p className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">
          <Bot aria-hidden="true" className="h-3.5 w-3.5" />
          AI Assistant
        </p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
          AI Business Assistant
        </h1>
        <p className="mt-2 max-w-3xl text-sm leading-relaxed text-slate-600">
          Ask questions about your business in English, Kinyarwanda, French, or Kiswahili. Answers are
          computed from your workspace&apos;s real sales, inventory, invoice, expense, and customer records
          using your role&apos;s permissions.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-xs text-slate-600">
        <span>
          Plan: <strong className="font-semibold text-navy-900">{effective.plan.name}</strong> ({effective.subscription.status})
          {" · "}Monthly AI messages: <strong className="font-semibold text-navy-900">{aiUsed}</strong>
          {aiLimit > 0 ? ` / ${aiLimit}` : " (no AI quota on this plan)"}
        </span>
        {access.can("billing.view") ? (
          <Link href={`/app/${businessId}/settings/subscription`} className="font-semibold text-brand-700 hover:text-brand-800">
            Manage subscription
          </Link>
        ) : null}
      </div>

      <AssistantChat
        businessId={businessId}
        businessName={access.business.name}
        defaultLanguage={defaultLanguage}
        aiStatus={aiStatus}
        initialConversations={conversations}
        initialDetail={initialDetail}
      />
    </div>
  );
}
