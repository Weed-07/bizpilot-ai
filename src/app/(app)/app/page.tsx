import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ArrowRight, Building2, ShieldCheck } from "lucide-react";
import { ConfigErrorPanel } from "@/components/auth/config-error";
import { BrandLogo } from "@/components/brand/logo";
import { AcceptInvitationButton } from "@/components/team/accept-invitation-button";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { isAuthConfigError } from "@/lib/auth";
import { getMembershipsForUser, requireUser } from "@/lib/auth/guards";
import { listMyPendingInvitations } from "@/lib/team/queries";
import { formatDate, initials } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Choose a workspace" };

export default async function WorkspacesPage() {
  let user;
  try {
    user = await requireUser();
  } catch (error) {
    if (isAuthConfigError(error)) {
      return (
        <div className="mx-auto flex min-h-screen max-w-md items-center px-5">
          <ConfigErrorPanel message={error.message} />
        </div>
      );
    }
    throw error;
  }

  const [memberships, invitations] = await Promise.all([
    getMembershipsForUser(user.id),
    listMyPendingInvitations(user.id),
  ]);
  if (memberships.length === 0 && invitations.length === 0) redirect("/onboarding");
  if (memberships.length === 1 && invitations.length === 0) {
    redirect(`/app/${memberships[0].businessId}`);
  }

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-4xl items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label="BizPilot AI home">
            <BrandLogo />
          </Link>
          <span className="text-sm text-slate-500">{user.email}</span>
        </div>
      </header>
      <main className="mx-auto max-w-4xl px-5 py-10 sm:px-8">
        <div className="max-w-2xl">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Your workspaces</p>
          <h1 className="mt-2 text-3xl font-semibold tracking-tight text-navy-900">Choose a business to continue</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">
            Your account belongs to more than one workspace. Access is checked on the server for every workspace.
          </p>
        </div>

        {invitations.length > 0 ? (
          <Card className="mt-8">
            <CardHeader>
              <CardTitle className="text-base">Pending team invitations</CardTitle>
              <CardDescription>
                You have been invited to join the workspaces below. Accepting adds you with the assigned
                role.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {invitations.map((invitation) => (
                <div
                  key={invitation.invitationId}
                  className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-navy-900">{invitation.businessName}</p>
                    <p className="mt-0.5 text-xs text-slate-600">
                      Role: {invitation.roleName} · Invited by {invitation.invitedByName} · Expires{" "}
                      {formatDate(invitation.expiresAt)}
                    </p>
                  </div>
                  <AcceptInvitationButton invitationId={invitation.invitationId} />
                </div>
              ))}
            </CardContent>
          </Card>
        ) : null}

        <div className="mt-8 grid gap-4 sm:grid-cols-2">
          {memberships.map((membership) => (
            <Link
              key={membership.businessId}
              href={`/app/${membership.businessId}`}
              className="group rounded-2xl border border-slate-200 bg-white p-5 shadow-card transition hover:border-brand-300 hover:shadow-lift"
            >
              <div className="flex items-start gap-4">
                <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-2xl bg-navy-900 text-sm font-semibold text-white">
                  {membership.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={membership.logoUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    initials(membership.name)
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-base font-semibold text-navy-900">{membership.name}</p>
                  <p className="mt-0.5 text-sm text-slate-600">
                    {membership.roleName} · {membership.currency}
                  </p>
                </div>
                <ArrowRight aria-hidden="true" className="h-4 w-4 text-slate-400 transition group-hover:translate-x-0.5 group-hover:text-brand-600" />
              </div>
            </Link>
          ))}
        </div>

        <Card className="mt-8">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck aria-hidden="true" className="h-4 w-4 text-brand-600" />
              Tenant isolation
            </CardTitle>
            <CardDescription>
              Each workspace has its own business_id, memberships, roles, and data. Opening a workspace you do not
              belong to returns a not-found page.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <EmptyState
              icon={<Building2 aria-hidden="true" className="h-5 w-5" />}
              title="Need another workspace?"
              description="Team invitations can be accepted above, and workspace owners can invite staff from Team settings."
              action={
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <Link href="/invitations" className={buttonVariants({ variant: "outline", size: "sm" })}>
                    View invitations
                  </Link>
                  <Link href="/" className={buttonVariants({ variant: "ghost", size: "sm" })}>
                    Back to home
                  </Link>
                </div>
              }
            />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
