import Link from "next/link";
import { BarChart3, Boxes, ClipboardList, History, PackageSearch, Tags, Truck } from "lucide-react";

const ITEMS = [
  { segment: "", label: "Products", icon: Boxes },
  { segment: "/categories", label: "Categories", icon: Tags },
  { segment: "/suppliers", label: "Suppliers", icon: Truck },
  { segment: "/purchases", label: "Purchases", icon: ClipboardList },
  { segment: "/movements", label: "Movements", icon: History },
  { segment: "/intelligence", label: "AI intelligence", icon: BarChart3 },
] as const;

export function InventoryNav({ businessId, active }: { businessId: string; active: string }) {
  return (
    <nav aria-label="Inventory sections" className="flex flex-wrap gap-2">
      {ITEMS.map((item) => {
        const href = `/app/${businessId}/inventory${item.segment}`;
        const isActive = active === item.segment;
        const Icon = item.icon;
        return (
          <Link
            key={item.segment}
            href={href}
            aria-current={isActive ? "page" : undefined}
            className={
              isActive
                ? "inline-flex items-center gap-1.5 rounded-full border border-brand-600 bg-brand-600 px-3 py-1.5 text-xs font-semibold text-white"
                : "inline-flex items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 transition hover:border-slate-300 hover:text-navy-900"
            }
          >
            <Icon aria-hidden="true" className="h-3.5 w-3.5" />
            {item.label}
          </Link>
        );
      })}
      <span className="sr-only">
        <PackageSearch aria-hidden="true" />
      </span>
    </nav>
  );
}
