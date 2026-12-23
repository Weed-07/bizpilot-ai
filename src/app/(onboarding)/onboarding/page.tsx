import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { ConfigErrorPanel } from "@/components/auth/config-error";
import { OnboardingWizard } from "@/components/onboarding/onboarding-wizard";
import { isAuthConfigError } from "@/lib/auth";
import { getMembershipsForUser, requireVerifiedUser } from "@/lib/auth/guards";
import { getActivePlans } from "@/lib/onboarding/plans";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Set up your workspace" };

export default async function OnboardingPage() {
  let user;
  try {
    user = await requireVerifiedUser();
  } catch (error) {
    if (isAuthConfigError(error)) {
      return (
        <div className="mx-auto mt-6 max-w-md">
          <ConfigErrorPanel message={error.message} />
        </div>
      );
    }
    throw error;
  }

  const memberships = await getMembershipsForUser(user.id);
  if (memberships.length > 0) {
    redirect(memberships.length === 1 ? `/app/${memberships[0].businessId}` : "/app");
  }

  const plans = await getActivePlans(user.id);

  return (
    <div className="space-y-6">
      <div className="max-w-2xl space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.16em] text-brand-200">Workspace setup</p>
        <h1 className="text-balance text-3xl font-semibold tracking-tight text-white sm:text-4xl">
          Let&apos;s set up your business workspace
        </h1>
        <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
          Welcome, {user.fullName}. A few details will shape your workspace, currency, and default team roles.
        </p>
      </div>

      <OnboardingWizard plans={plans} defaultEmail={user.email} />
    </div>
  );
}
