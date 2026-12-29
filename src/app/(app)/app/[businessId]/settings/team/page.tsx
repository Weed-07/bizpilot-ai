import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, Mail, ShieldCheck, UserPlus, Users } from "lucide-react";
import { InvitationRow } from "@/components/team/invitation-row";
import { InviteMemberForm } from "@/components/team/invite-member-form";
import { TeamMemberRow } from "@/components/team/team-member-row";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { getEffectivePlan, staffSeatLimit } from "@/lib/billing/plans";
import {
  getTeamCapacity,
  listAssignableRoles,
  listTeamInvitations,
  listTeamMembers,
} from "@/lib/team/queries";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Team & roles" };

export default async function TeamSettingsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  const basePath = `/app/${businessId}`;

  if (!access.can("members.view")) {
    return (
      <div className="space-y-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Settings</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Team &amp; roles
          </h1>
        </div>
        <EmptyState
          icon={<ShieldCheck aria-hidden="true" className="h-5 w-5" />}
          title="Team access is restricted"
          description="Your role does not include permission to view team members. Ask the business owner or an administrator for access."
          action={
            <Link href={basePath} className={buttonVariants({ variant: "outline", size: "sm" })}>
              Back to dashboard
            </Link>
          }
        />
      </div>
    );
  }

  const [capacity, members, roles, invitations, effective] = await Promise.all([
    getTeamCapacity(user.id, businessId),
    listTeamMembers(user.id, businessId),
    listAssignableRoles(user.id, businessId),
    listTeamInvitations(user.id, businessId),
    getEffectivePlan(user.id, businessId),
  ]);

  const canManage = access.can("members.manage");
  const remaining = Math.max(0, capacity.staffLimit - capacity.staffUsed);
  const atCapacity = remaining <= 0;
  const plan = effective?.plan ?? null;
  const maxUsers = plan ? staffSeatLimit(plan) : 0;
  const canInviteUnlimited = Boolean(plan?.features.multiple_staff_accounts);
  const activeCount = members.filter((member) => member.status === "active").length;
  const pendingInvitationCount = invitations.filter((invitation) => invitation.status === "pending").length;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Settings</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Team &amp; roles
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Add staff to {access.business.name}, assign roles, and control workspace access. Permissions are
            enforced on the server for every request.
          </p>
        </div>
        <Link
          href={basePath}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to dashboard
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.15fr_0.85fr]">
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Users aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Staff seats
            </CardTitle>
            <CardDescription>
              {plan
                ? `${plan.name} plan · ${capacity.staffUsed} of ${capacity.staffLimit} staff seats used (owner excluded).`
                : "No active plan was found for this workspace."}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex flex-wrap gap-4 text-sm">
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-2.5">
                <p className="text-xs text-slate-500">Active members</p>
                <p className="mt-0.5 text-lg font-semibold text-navy-900">{activeCount}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-2.5">
                <p className="text-xs text-slate-500">Pending invitations</p>
                <p className="mt-0.5 text-lg font-semibold text-navy-900">{pendingInvitationCount}</p>
              </div>
              <div className="rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-2.5">
                <p className="text-xs text-slate-500">Staff seats left</p>
                <p className="mt-0.5 text-lg font-semibold text-navy-900">{remaining}</p>
              </div>
            </div>

            <div className="h-2 overflow-hidden rounded-full bg-slate-100">
              <div
                className="h-full rounded-full bg-brand-500"
                style={{
                  width: `${
                    capacity.staffLimit > 0
                      ? Math.min(100, Math.round((capacity.staffUsed / capacity.staffLimit) * 100))
                      : 100
                  }%`,
                }}
              />
            </div>

            {atCapacity ? (
              <Alert variant="warning" title="Staff seat limit reached">
                {canInviteUnlimited ? (
                  <>
                    Your plan includes up to {capacity.staffLimit} staff accounts. Deactivate or remove a
                    staff member to free a seat.
                  </>
                ) : (
                  <>
                    Your current plan allows {capacity.staffLimit} staff{" "}
                    {capacity.staffLimit === 1 ? "account" : "accounts"}. Upgrade to Premium for multiple
                    staff accounts or remove a pending invitation/member.
                  </>
                )}{" "}
                <Link
                  href={`${basePath}/settings/subscription`}
                  className="font-semibold underline underline-offset-2"
                >
                  View plans
                </Link>
              </Alert>
            ) : null}
            {!canManage ? (
              <p className="text-xs text-slate-500">
                You can view the team, but adding, inviting, changing roles, and deactivating members
                requires team management permission.
              </p>
            ) : null}
            {plan && maxUsers === 0 ? (
              <p className="text-xs text-slate-500">This plan has no staff seats configured.</p>
            ) : null}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <ShieldCheck aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Roles &amp; access
            </CardTitle>
            <CardDescription>Built-in workspace roles available for staff.</CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="space-y-2.5 text-sm">
              <li>
                <p className="font-semibold text-navy-900">Business Owner</p>
                <p className="text-xs leading-relaxed text-slate-500">
                  Full access, including users, subscriptions, and permissions. Ownership cannot be
                  transferred or removed here.
                </p>
              </li>
              {roles.map((role) => (
                <li key={role.id}>
                  <p className="font-semibold text-navy-900">{role.name}</p>
                  <p className="text-xs leading-relaxed text-slate-500">{role.description}</p>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>
      </div>

      {canManage ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <UserPlus aria-hidden="true" className="h-5 w-5 text-brand-600" />
              Add or invite staff
            </CardTitle>
            <CardDescription>
              Enter the person&apos;s email and choose a role. Existing accounts join immediately; new
              emails become pending invitations.
            </CardDescription>
          </CardHeader>
          <CardContent>
            {atCapacity ? (
              <p className="text-sm text-slate-600">
                No staff seats are available. Free a seat or upgrade the plan to add another person.
              </p>
            ) : (
              <InviteMemberForm businessId={businessId} roles={roles} />
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle>Team members</CardTitle>
          <CardDescription>
            Deactivating suspends access immediately. Removing revokes workspace access. The owner is
            protected from role changes, deactivation, and removal.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {members.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Users aria-hidden="true" className="h-5 w-5" />}
                title="No team members yet"
                description="Add staff above to collaborate in this workspace."
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {members.map((member) => (
                <TeamMemberRow
                  key={member.memberId}
                  businessId={businessId}
                  member={{
                    memberId: member.memberId,
                    userId: member.userId,
                    email: member.email,
                    fullName: member.fullName,
                    roleId: member.roleId,
                    roleKey: member.roleKey,
                    roleName: member.roleName,
                    status: member.status,
                    isOwner: member.isOwner,
                    joinedAt: member.joinedAt,
                  }}
                  roles={roles}
                  canManage={canManage}
                  currentUserId={user.id}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Mail aria-hidden="true" className="h-5 w-5 text-brand-600" />
            Invitations
          </CardTitle>
          <CardDescription>
            Pending invitations for people who have not joined yet. Email delivery is not active in this
            build; invitees see pending invitations after signing in with the invited address.
          </CardDescription>
        </CardHeader>
        <CardContent className="p-0">
          {invitations.length === 0 ? (
            <div className="p-6">
              <EmptyState
                icon={<Mail aria-hidden="true" className="h-5 w-5" />}
                title="No invitations yet"
                description="Invite a staff member by email above. Their invitation will appear here until it is accepted, expires, or is revoked."
              />
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {invitations.map((invitation) => (
                <InvitationRow
                  key={invitation.id}
                  businessId={businessId}
                  invitation={{
                    id: invitation.id,
                    email: invitation.email,
                    roleName: invitation.roleName,
                    status: invitation.status,
                    invitedByName: invitation.invitedByName,
                    expiresAt: invitation.expiresAt,
                    createdAt: invitation.createdAt,
                  }}
                  canManage={canManage}
                />
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
