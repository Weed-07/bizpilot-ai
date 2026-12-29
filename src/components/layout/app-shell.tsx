"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Bell,
  Bot,
  Building2,
  ChevronDown,
  CreditCard,
  FileText,
  LayoutDashboard,
  LogOut,
  Megaphone,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  ReceiptText,
  Settings2,
  ShieldCheck,
  ShoppingCart,
  SlidersHorizontal,
  UserPlus,
  UserRound,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { logoutAction } from "@/actions/auth";
import { BrandLogo } from "@/components/brand/logo";
import {
  NotificationBell,
  type ShellNotification,
} from "@/components/notifications/notification-bell";
import { SubmitButton } from "@/components/ui/submit-button";
import { cn, initials } from "@/lib/utils";

export type ShellUser = {
  fullName: string;
  email: string;
  avatarUrl: string | null;
};

export type ShellBusiness = {
  id: string;
  name: string;
  logoUrl: string | null;
  currency: string;
};

type NavItem = {
  label: string;
  href: string;
  icon: typeof LayoutDashboard;
  anyPermission?: string[];
  badge?: number;
};

function buildOperationsNav(base: string, isOwner: boolean, permissions: string[]): NavItem[] {
  const can = (key: string) => isOwner || permissions.includes(key);
  const items: NavItem[] = [
    { label: "Dashboard", href: base, icon: LayoutDashboard },
  ];
  if (can("sales.view")) {
    items.push({ label: "Sales", href: `${base}/sales`, icon: ShoppingCart });
  }
  if (can("invoices.view")) {
    items.push({ label: "Invoices", href: `${base}/invoices`, icon: FileText });
  }
  if (can("payments.view")) {
    items.push({ label: "Payments", href: `${base}/payments`, icon: Wallet });
  }
  if (can("expenses.view")) {
    items.push({ label: "Expenses", href: `${base}/expenses`, icon: ReceiptText });
  }
  if (can("products.view") || can("inventory.view")) {
    items.push({ label: "Inventory", href: `${base}/inventory`, icon: Package });
  }
  if (can("customers.view")) {
    items.push({ label: "Customers", href: `${base}/customers`, icon: Users });
  }
  if (
    can("sales.view") ||
    can("expenses.view") ||
    can("invoices.view") ||
    can("products.view") ||
    can("customers.view")
  ) {
    items.push({ label: "Reports", href: `${base}/reports`, icon: BarChart3 });
  }
  if (can("ai.use")) {
    items.push({ label: "AI Assistant", href: `${base}/ai-assistant`, icon: Bot });
    items.push({ label: "Marketing", href: `${base}/marketing`, icon: Megaphone });
  }
  return items;
}

function buildAccountNav(
  base: string,
  isOwner: boolean,
  permissions: string[],
  unreadCount: number,
  pendingInvitationCount: number,
  isPlatformAdmin: boolean,
): NavItem[] {
  const can = (key: string) => isOwner || permissions.includes(key);
  const items: NavItem[] = [
    { label: "Profile & security", href: `${base}/settings/profile`, icon: UserRound },
  ];
  if (can("notifications.view")) {
    items.push({
      label: "Notifications",
      href: `${base}/notifications`,
      icon: Bell,
      badge: unreadCount,
    });
  }
  items.push({
    label: "Notification preferences",
    href: `${base}/settings/notifications`,
    icon: SlidersHorizontal,
  });
  if (can("members.view")) {
    items.push({ label: "Team & roles", href: `${base}/settings/team`, icon: Users });
  }
  if (can("billing.view") || can("billing.manage")) {
    items.push({
      label: "Subscription & billing",
      href: `${base}/settings/subscription`,
      icon: CreditCard,
    });
  }
  if (can("business.manage")) {
    items.push({
      label: "Business settings",
      href: `${base}/settings/business`,
      icon: Settings2,
    });
  }
  if (pendingInvitationCount > 0) {
    items.push({
      label: "Pending invitations",
      href: "/invitations",
      icon: UserPlus,
      badge: pendingInvitationCount,
    });
  }
  if (isPlatformAdmin) {
    items.push({ label: "Platform admin", href: "/admin", icon: ShieldCheck });
  }
  return items;
}

function businessInitials(name: string) {
  return initials(name) || "B";
}

function SidebarBody({
  user,
  business,
  roleName,
  isOwner,
  permissions,
  unreadCount = 0,
  pendingInvitationCount = 0,
  isPlatformAdmin = false,
  collapsed = false,
  mobile = false,
  onNavigate,
}: {
  user: ShellUser;
  business: ShellBusiness;
  roleName: string;
  isOwner: boolean;
  permissions: string[];
  unreadCount?: number;
  pendingInvitationCount?: number;
  isPlatformAdmin?: boolean;
  collapsed?: boolean;
  mobile?: boolean;
  onNavigate?: () => void;
}) {
  const pathname = usePathname();
  const base = `/app/${business.id}`;
  const operationsNav = buildOperationsNav(base, isOwner, permissions);
  const accountNav = buildAccountNav(
    base,
    isOwner,
    permissions,
    unreadCount,
    pendingInvitationCount,
    isPlatformAdmin,
  );
  const overviewActive = pathname === base;

  return (
    <>
      <div className={cn("flex h-16 items-center border-b border-white/10", collapsed ? "justify-center px-2" : "justify-between px-5")}>
        <Link href={base} onClick={onNavigate} aria-label="BizPilot AI workspace home" className="rounded-xl">
          <BrandLogo tone="light" showWordmark={!collapsed} />
        </Link>
        {mobile ? (
          <button
            type="button"
            onClick={onNavigate}
            aria-label="Close navigation"
            className="rounded-lg p-2 text-slate-300 transition hover:bg-white/10 hover:text-white"
          >
            <X aria-hidden="true" className="h-5 w-5" />
          </button>
        ) : null}
      </div>

      <div className={cn("border-b border-white/10 py-4", collapsed ? "px-2" : "px-4")}>
        <div className={cn("rounded-2xl border border-white/10 bg-white/[0.05]", collapsed ? "p-2" : "p-3")}>
          <div className={cn("flex items-center gap-3", collapsed && "justify-center")}>
            <span className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl bg-white/10 text-sm font-semibold text-white">
              {business.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={business.logoUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                businessInitials(business.name)
              )}
            </span>
            {!collapsed ? (
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-semibold text-white" title={business.name}>
                  {business.name}
                </p>
                <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-400">
                  <span className="truncate">{roleName}</span>
                  {isOwner ? (
                    <span className="rounded-full bg-brand-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-brand-200">
                      Owner
                    </span>
                  ) : null}
                </p>
              </div>
            ) : null}
          </div>
        </div>
      </div>

      <nav aria-label="Workspace navigation" className={cn("flex-1 overflow-y-auto py-4", collapsed ? "px-2" : "px-3")}>
        {!collapsed ? (
          <div className="mb-2 px-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Operations</p>
          </div>
        ) : null}
        <ul className="space-y-1">
          {operationsNav.map((item) => {
            const active = item.href === base ? overviewActive : pathname.startsWith(item.href);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                    collapsed && "justify-center px-2",
                    active
                      ? "bg-white/10 text-white"
                      : "text-slate-300 hover:bg-white/[0.06] hover:text-white",
                  )}
                >
                  {active ? (
                    <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-brand-400" />
                  ) : null}
                  <item.icon aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
                  {!collapsed ? <span className="truncate">{item.label}</span> : <span className="sr-only">{item.label}</span>}
                </Link>
              </li>
            );
          })}
        </ul>

        {!collapsed ? (
          <div className="mt-7 px-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500">Account</p>
          </div>
        ) : (
          <div aria-hidden="true" className="mx-2 my-5 h-px bg-white/10" />
        )}

        <ul className={cn("mt-2 space-y-1", collapsed && "mt-3")}>
          {accountNav.map((item) => {
            const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  onClick={onNavigate}
                  aria-current={active ? "page" : undefined}
                  title={collapsed ? item.label : undefined}
                  className={cn(
                    "group relative flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                    collapsed && "justify-center px-2",
                    active
                      ? "bg-white/10 text-white"
                      : "text-slate-300 hover:bg-white/[0.06] hover:text-white",
                  )}
                >
                  {active ? (
                    <span aria-hidden="true" className="absolute inset-y-2 left-0 w-0.5 rounded-full bg-brand-400" />
                  ) : null}
                  <item.icon aria-hidden="true" className="h-[18px] w-[18px] shrink-0" />
                  {!collapsed ? (
                    <>
                      <span className="min-w-0 flex-1 truncate">{item.label}</span>
                      {item.badge && item.badge > 0 ? (
                        <span className="rounded-full bg-brand-500/30 px-1.5 py-0.5 text-[10px] font-semibold text-brand-100">
                          {item.badge > 99 ? "99+" : item.badge}
                        </span>
                      ) : null}
                    </>
                  ) : (
                    <>
                      <span className="sr-only">{item.label}</span>
                      {item.badge && item.badge > 0 ? (
                        <span
                          aria-hidden="true"
                          className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full bg-brand-400"
                        />
                      ) : null}
                    </>
                  )}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className={cn("border-t border-white/10 p-3", collapsed && "px-2")}>
        {mobile ? (
          <div className="space-y-3">
            <div className="flex items-center gap-3 rounded-xl bg-white/[0.05] px-3 py-2.5">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center overflow-hidden rounded-full bg-brand-500/20 text-xs font-semibold text-brand-100">
                {user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  initials(user.fullName)
                )}
              </span>
              <div className="min-w-0">
                <p className="truncate text-sm font-medium text-white">{user.fullName}</p>
                <p className="truncate text-xs text-slate-400">{user.email}</p>
              </div>
            </div>
            <form action={logoutAction}>
              <SubmitButton
                variant="ghost"
                className="w-full justify-start text-slate-300 hover:bg-white/10 hover:text-white"
                pendingText="Signing out…"
              >
                <LogOut aria-hidden="true" className="h-4 w-4" />
                Sign out
              </SubmitButton>
            </form>
          </div>
        ) : (
          <p className={cn("px-3 text-[11px] leading-relaxed text-slate-500", collapsed && "sr-only")}>
            BizPilot AI · Tenant-isolated workspace
          </p>
        )}
      </div>
    </>
  );
}

export function AppShell({
  user,
  business,
  roleName,
  isOwner,
  permissions,
  workspaceCount,
  notifications,
  pendingInvitationCount = 0,
  isPlatformAdmin = false,
  children,
}: {
  user: ShellUser;
  business: ShellBusiness;
  roleName: string;
  isOwner: boolean;
  permissions: string[];
  workspaceCount: number;
  notifications?: { unreadCount: number; items: ShellNotification[] };
  pendingInvitationCount?: number;
  isPlatformAdmin?: boolean;
  children: ReactNode;
}) {
  const [collapsed, setCollapsed] = useState(false);
  const [hydrated, setHydrated] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const pathname = usePathname();
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const base = `/app/${business.id}`;

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem("bizpilot:sidebar-collapsed");
      if (stored === "1") setCollapsed(true);
    } catch {
      // Storage can be unavailable in private browsing; default to expanded.
    }
    setHydrated(true);
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem("bizpilot:sidebar-collapsed", collapsed ? "1" : "0");
    } catch {
      // Ignore storage failures.
    }
  }, [collapsed, hydrated]);

  useEffect(() => {
    setMobileOpen(false);
  }, [pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [mobileOpen]);

  return (
    <div className="flex min-h-screen bg-slate-50">
      <aside
        className={cn(
          "sticky top-0 hidden h-screen shrink-0 flex-col bg-navy-900 text-white transition-[width] duration-200 lg:flex",
          collapsed ? "w-[4.75rem]" : "w-64",
        )}
      >
        <SidebarBody
          user={user}
          business={business}
          roleName={roleName}
          isOwner={isOwner}
          permissions={permissions}
          unreadCount={notifications?.unreadCount ?? 0}
          pendingInvitationCount={pendingInvitationCount}
          isPlatformAdmin={isPlatformAdmin}
          collapsed={collapsed}
        />
        <div className="border-t border-white/10 p-3">
          <button
            type="button"
            onClick={() => setCollapsed((current) => !current)}
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
            aria-expanded={!collapsed}
            className={cn(
              "flex h-9 w-full items-center gap-2 rounded-lg px-3 text-xs font-medium text-slate-400 transition hover:bg-white/[0.06] hover:text-white",
              collapsed && "justify-center px-2",
            )}
          >
            {collapsed ? (
              <PanelLeftOpen aria-hidden="true" className="h-4 w-4" />
            ) : (
              <>
                <PanelLeftClose aria-hidden="true" className="h-4 w-4" />
                <span>Collapse sidebar</span>
              </>
            )}
          </button>
        </div>
      </aside>

      {mobileOpen ? (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="Navigation menu">
          <button
            type="button"
            aria-label="Close navigation"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 h-full w-full bg-navy-950/60 backdrop-blur-sm"
          />
          <div className="relative flex h-full w-72 max-w-[86vw] flex-col bg-navy-900 text-white shadow-2xl">
            <button ref={closeButtonRef} type="button" className="sr-only" onClick={() => setMobileOpen(false)}>
              Close navigation
            </button>
            <SidebarBody
              user={user}
              business={business}
              roleName={roleName}
              isOwner={isOwner}
              permissions={permissions}
              unreadCount={notifications?.unreadCount ?? 0}
              pendingInvitationCount={pendingInvitationCount}
              isPlatformAdmin={isPlatformAdmin}
              mobile
              onNavigate={() => setMobileOpen(false)}
            />
          </div>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center justify-between gap-3 border-b border-slate-200/80 bg-white/90 px-4 backdrop-blur sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={mobileOpen}
              className="inline-flex h-10 w-10 items-center justify-center rounded-xl text-navy-800 transition hover:bg-slate-100 focus-visible:ring-2 focus-visible:ring-brand-500 lg:hidden"
            >
              <Menu aria-hidden="true" className="h-5 w-5" />
            </button>
            <div className="min-w-0 lg:hidden">
              <p className="truncate text-sm font-semibold text-navy-900">{business.name}</p>
              <p className="text-[11px] text-slate-500">{roleName}</p>
            </div>
            <div className="hidden items-center gap-2 text-sm text-slate-500 lg:flex">
              <Building2 aria-hidden="true" className="h-4 w-4" />
              <span className="font-medium text-navy-900">{business.name}</span>
              <span aria-hidden="true" className="text-slate-300">/</span>
              <span>Workspace</span>
            </div>
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            {notifications ? (
              <NotificationBell
                businessId={business.id}
                initialNotifications={notifications.items}
                initialUnreadCount={notifications.unreadCount}
              />
            ) : null}
          <details className="group relative">
            <summary className="flex cursor-pointer list-none items-center gap-2.5 rounded-xl px-2 py-1.5 transition hover:bg-slate-100 [&::-webkit-details-marker]:hidden">
              <span className="flex h-9 w-9 items-center justify-center overflow-hidden rounded-full bg-navy-900 text-xs font-semibold text-white">
                {user.avatarUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={user.avatarUrl} alt="" className="h-full w-full object-cover" />
                ) : (
                  initials(user.fullName)
                )}
              </span>
              <span className="hidden text-left sm:block">
                <span className="block max-w-[10rem] truncate text-sm font-semibold leading-tight text-navy-900">
                  {user.fullName}
                </span>
                <span className="block text-xs text-slate-500">{roleName}</span>
              </span>
              <ChevronDown aria-hidden="true" className="h-4 w-4 text-slate-400 transition group-open:rotate-180" />
            </summary>
            <div className="absolute right-0 z-50 mt-2 w-60 rounded-2xl border border-slate-200 bg-white p-2 shadow-lift">
              <div className="px-3 py-2">
                <p className="truncate text-sm font-semibold text-navy-900">{user.fullName}</p>
                <p className="truncate text-xs text-slate-500">{user.email}</p>
              </div>
              <div className="my-1 h-px bg-slate-100" />
              <Link
                href={`${base}/settings/profile`}
                className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-navy-800 transition hover:bg-slate-50"
              >
                <Settings2 aria-hidden="true" className="h-4 w-4 text-slate-500" />
                Profile &amp; security
              </Link>
              {workspaceCount > 1 ? (
                <Link
                  href="/app"
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-navy-800 transition hover:bg-slate-50"
                >
                  <Building2 aria-hidden="true" className="h-4 w-4 text-slate-500" />
                  Switch workspace
                </Link>
              ) : null}
              {pendingInvitationCount > 0 ? (
                <Link
                  href="/invitations"
                  className="flex items-center justify-between gap-2.5 rounded-lg px-3 py-2 text-sm text-navy-800 transition hover:bg-slate-50"
                >
                  <span className="flex items-center gap-2.5">
                    <UserPlus aria-hidden="true" className="h-4 w-4 text-slate-500" />
                    Pending invitations
                  </span>
                  <span className="rounded-full bg-brand-50 px-1.5 py-0.5 text-[10px] font-semibold text-brand-700">
                    {pendingInvitationCount}
                  </span>
                </Link>
              ) : null}
              {isPlatformAdmin ? (
                <Link
                  href="/admin"
                  className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-sm text-navy-800 transition hover:bg-slate-50"
                >
                  <ShieldCheck aria-hidden="true" className="h-4 w-4 text-slate-500" />
                  Platform admin
                </Link>
              ) : null}
              <div className="my-1 h-px bg-slate-100" />
              <form action={logoutAction}>
                <SubmitButton
                  variant="ghost"
                  size="sm"
                  className="w-full justify-start text-red-700 hover:bg-red-50 hover:text-red-800"
                  pendingText="Signing out…"
                >
                  <LogOut aria-hidden="true" className="h-4 w-4" />
                  Sign out
                </SubmitButton>
              </form>
            </div>
          </details>
          </div>
        </header>

        <main className="flex-1 px-4 py-6 sm:px-6 lg:px-8 lg:py-8">
          <div className="mx-auto w-full max-w-6xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
