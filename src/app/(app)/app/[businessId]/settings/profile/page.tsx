import type { Metadata } from "next";
import Link from "next/link";
import { ArrowLeft, KeyRound, ShieldCheck, UserRound } from "lucide-react";
import { ChangePasswordForm } from "@/components/profile/change-password-form";
import { ProfileForm } from "@/components/profile/profile-form";
import { SessionsPanel } from "@/components/profile/sessions-panel";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { getAuthAdapter } from "@/lib/auth";
import { requireBusinessAccess } from "@/lib/auth/guards";
import type { SessionInfo } from "@/lib/auth/types";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Profile & security" };

export default async function ProfileSettingsPage({
  params,
}: {
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;
  const { user, access } = await requireBusinessAccess(businessId);
  const adapter = getAuthAdapter();

  let sessions: SessionInfo[] = [];
  let loadFailed = false;
  try {
    sessions = await adapter.listSessions();
  } catch {
    loadFailed = true;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Account settings</p>
          <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
            Profile &amp; security
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
            Manage how you appear in {access.business.name}, update your password, and review active sessions.
          </p>
        </div>
        <Link
          href={`/app/${access.business.id}`}
          className={buttonVariants({ variant: "outline", size: "sm", className: "w-fit" })}
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" />
          Back to workspace
        </Link>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.2fr_0.8fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <UserRound aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Personal profile
              </CardTitle>
              <CardDescription>
                Your name appears in audit logs and workspace activity. Phone, language, and timezone are optional
                preferences.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ProfileForm
                defaultValues={{
                  email: user.email,
                  fullName: user.fullName,
                  phone: user.phone ?? "",
                  locale: user.locale,
                  timezone: user.timezone,
                  avatarUrl: user.avatarUrl ?? "",
                }}
              />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <KeyRound aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Password
              </CardTitle>
              <CardDescription>
                {adapter.provider === "local"
                  ? "Confirm your current password, then choose a new one. At least 10 characters with a letter and a number."
                  : "Choose a new password. Supabase Auth will verify this session and sign out your other devices."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <ChangePasswordForm requireCurrentPassword={adapter.provider === "local"} />
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <ShieldCheck aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Sessions
              </CardTitle>
              <CardDescription>
                {adapter.provider === "local"
                  ? "Signed-in devices for your account. Sessions expire automatically after 30 days."
                  : "Active session controls for your Supabase Auth account."}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <SessionsPanel provider={adapter.provider} sessions={sessions} loadFailed={loadFailed} />
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="text-base">Account status</CardTitle>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500">Email verified</span>
                <span className="font-semibold text-emerald-700">{user.emailVerified ? "Yes" : "No"}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500">Auth provider</span>
                <span className="font-semibold capitalize text-navy-900">{adapter.provider}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-slate-500">Workspace role</span>
                <span className="font-semibold text-navy-900">{access.membership.roleName}</span>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
