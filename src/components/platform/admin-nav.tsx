"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  AlertTriangle,
  Building2,
  LayoutDashboard,
  LifeBuoy,
  PackageCheck,
  Users,
} from "lucide-react";
import { cn } from "@/lib/utils";

const ICONS = {
  overview: LayoutDashboard,
  businesses: Building2,
  users: Users,
  plans: PackageCheck,
  support: LifeBuoy,
  errors: AlertTriangle,
} as const;

export function AdminNav({
  items,
}: {
  items: ReadonlyArray<{
    href: string;
    label: string;
    icon: keyof typeof ICONS;
  }>;
}) {
  const pathname = usePathname();

  return (
    <nav aria-label="Platform admin" className="border-t border-slate-100">
      <ul className="mx-auto flex max-w-7xl items-center gap-1 overflow-x-auto px-3 sm:px-5 lg:px-7">
        {items.map((item) => {
          const Icon = ICONS[item.icon];
          const active =
            item.href === "/admin"
              ? pathname === "/admin"
              : pathname === item.href || pathname.startsWith(`${item.href}/`);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "relative flex items-center gap-2 whitespace-nowrap px-3 py-3 text-sm font-medium transition",
                  active ? "text-navy-900" : "text-slate-500 hover:text-navy-900",
                )}
              >
                <Icon aria-hidden="true" className="h-4 w-4" />
                {item.label}
                {active ? (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-brand-500"
                  />
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
