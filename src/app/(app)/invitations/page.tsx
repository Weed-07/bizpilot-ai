import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail } from "lucide-react";
import { ConfigErrorPanel } from "@/components/auth/config-error";
import { BrandLogo } from "@/components/brand/logo";
import { AcceptInvitationButton } from "@/components/team/accept-invitation-button";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { isAuthConfigError } from "@/lib/auth";
import { requireUser } from "@/lib/auth/guards";
import { listMyPendingInvitations } from "@/lib/team/queries";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Pending invitations" };

export default async function InvitationsPage() {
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

  const invitations = await listMyPendingInvitations(user.id);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="border-b border-slate-200/80 bg-white">
        <div className="mx-auto flex h-16 max-w-3xl items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label="BizPilot AI home">
            <BrandLogo />
          </Link>
          <span className="text-sm text-slate-500">{user.email}</span>
        </div>
      </header>
      <main className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Team</p>
            <h1 className="mt-2 text-3xl font-semibold tracking-tight text-navy-900">
              Pending invitations
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-slate-600">
              Invitations sent to {user.email}. Accepting adds you to the business workspace with the
              assigned role. Your email must be verified first.
            </p>
          </div>
          <Link href="/app" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            Workspaces
          </Link>
        </div>

        {invitations.length === 0 ? (
          <div className="mt-8">
            <EmptyState
              icon={<Mail aria-hidden="true" className="h-5 w-5" />}
              title="No pending invitations"
              description="When a workspace owner or administrator invites this email address, the invitation will appear here."
              action={
                <Link href="/app" className={buttonVariants({ variant: "primary", size: "sm" })}>
                  Go to workspaces
                </Link>
              }
            />
          </div>
        ) : (
          <ul className="mt-8 space-y-4">
            {invitations.map((invitation) => (
              <li key={invitation.invitationId}>
                <Card>
                  <CardContent className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="text-base font-semibold text-navy-900">
                        {invitation.businessName}
                      </p>
                      <p className="mt-1 text-sm text-slate-600">
                        Role: <span className="font-medium text-navy-900">{invitation.roleName}</span>
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        Invited by {invitation.invitedByName} · Expires {formatDate(invitation.expiresAt)}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <AcceptInvitationButton invitationId={invitation.invitationId} />
                    </div>
                  </CardContent>
                </Card>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
