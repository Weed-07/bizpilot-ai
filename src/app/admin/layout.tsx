import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LogOut } from "lucide-react";
import { logoutAction } from "@/actions/auth";
import { ConfigErrorPanel } from "@/components/auth/config-error";
import { BrandLogo } from "@/components/brand/logo";
import { AdminNav } from "@/components/platform/admin-nav";
import { SubmitButton } from "@/components/ui/submit-button";
import { isAuthConfigError } from "@/lib/auth";
import { getCurrentUser } from "@/lib/auth/guards";
import { isPlatformAdminUser } from "@/lib/platform/authorization";

export const dynamic = "force-dynamic";

const NAV_ITEMS = [
  { href: "/admin", label: "Overview", icon: "overview" },
  { href: "/admin/businesses", label: "Businesses", icon: "businesses" },
  { href: "/admin/users", label: "Users", icon: "users" },
  { href: "/admin/plans", label: "Plans", icon: "plans" },
  { href: "/admin/support", label: "Support", icon: "support" },
  { href: "/admin/errors", label: "Errors", icon: "errors" },
] as const;

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  let user;
  try {
    user = await getCurrentUser();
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
  if (!user) redirect("/login?next=/admin");
  const isAdmin = await isPlatformAdminUser(user.id);
  if (!isAdmin) notFound();

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-30 border-b border-slate-200/80 bg-white/95 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
          <div className="flex items-center gap-3">
            <Link href="/admin" aria-label="BizPilot AI platform admin">
              <BrandLogo />
            </Link>
            <span className="hidden rounded-full bg-navy-900 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide text-white sm:inline-flex">
              Platform admin
            </span>
          </div>
          <div className="flex items-center gap-2">
            <Link
              href="/app"
              className="hidden rounded-lg px-3 py-1.5 text-sm font-medium text-slate-600 transition hover:bg-slate-100 hover:text-navy-900 sm:inline-flex"
            >
              My workspaces
            </Link>
            <span className="hidden max-w-[14rem] truncate text-sm text-slate-500 md:inline">
              {user.email}
            </span>
            <form action={logoutAction}>
              <SubmitButton
                variant="outline"
                size="sm"
                pendingText="Signing out…"
                className="h-9"
              >
                <LogOut aria-hidden="true" className="h-4 w-4" />
                Sign out
              </SubmitButton>
            </form>
          </div>
        </div>
        <AdminNav items={NAV_ITEMS} />
      </header>
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 lg:px-8">{children}</main>
    </div>
  );
}
