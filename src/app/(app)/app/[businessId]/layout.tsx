import { ConfigErrorPanel } from "@/components/auth/config-error";
import { AppShell } from "@/components/layout/app-shell";
import { isAuthConfigError } from "@/lib/auth";
import {
  getMembershipsForUser,
  requireBusinessAccess,
  type BusinessAccess,
} from "@/lib/auth/guards";
import type { AuthUser } from "@/lib/auth/types";

export const dynamic = "force-dynamic";

export default async function BusinessLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ businessId: string }>;
}) {
  const { businessId } = await params;

  let user: AuthUser;
  let access: BusinessAccess;
  try {
    const result = await requireBusinessAccess(businessId);
    user = result.user;
    access = result.access;
  } catch (error) {
    if (isAuthConfigError(error)) {
      return (
        <div className="flex min-h-screen items-center justify-center bg-slate-50 px-5">
          <div className="w-full max-w-md">
            <ConfigErrorPanel message={error.message} />
          </div>
        </div>
      );
    }
    throw error;
  }

  let workspaceCount = 1;
  try {
    workspaceCount = (await getMembershipsForUser(user.id)).length;
  } catch {
    workspaceCount = 1;
  }

  return (
    <AppShell
      user={{ fullName: user.fullName, email: user.email, avatarUrl: user.avatarUrl }}
      business={{
        id: access.business.id,
        name: access.business.name,
        logoUrl: access.business.logoUrl,
        currency: access.business.currency,
      }}
      roleName={access.membership.roleName}
      isOwner={access.membership.isOwner}
      permissions={access.permissions}
      workspaceCount={workspaceCount}
    >
      {children}
    </AppShell>
  );
}
