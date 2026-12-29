import type { Metadata } from "next";
import Link from "next/link";
import { Building2 } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { subscriptionStatusLabel } from "@/lib/billing/catalog";
import { requirePlatformAdmin } from "@/lib/platform/authorization";
import { listPlatformBusinesses } from "@/lib/platform/queries";
import { formatDate } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Businesses · Platform admin" };

export default async function AdminBusinessesPage() {
  const admin = await requirePlatformAdmin();
  const businesses = await listPlatformBusinesses(admin.id);

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Platform admin</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
          Registered businesses
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Review subscriptions, owners, and team counts. Open a business to adjust its subscription or
          inspect billing history.
        </p>
      </div>

      {businesses.length === 0 ? (
        <EmptyState
          icon={<Building2 aria-hidden="true" className="h-5 w-5" />}
          title="No businesses registered yet"
          description="Businesses appear here after owners finish onboarding."
        />
      ) : (
        <Card>
          <CardContent className="p-0">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[820px] text-left text-sm">
                <thead className="border-b border-slate-100 bg-slate-50 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th scope="col" className="px-5 py-3 font-semibold">Business</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Owner</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Plan</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Status</th>
                    <th scope="col" className="px-4 py-3 text-right font-semibold">Members</th>
                    <th scope="col" className="px-4 py-3 font-semibold">Created</th>
                    <th scope="col" className="px-5 py-3 text-right font-semibold">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {businesses.map((business) => (
                    <tr key={business.id}>
                      <td className="px-5 py-3">
                        <p className="font-medium text-navy-900">{business.name}</p>
                        <p className="text-xs text-slate-500">
                          {business.category} · {business.country}
                        </p>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-600">
                        {business.ownerEmail ?? "—"}
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {business.planName ?? "No plan"}
                        <span className="block text-slate-400">{business.planCode ?? ""}</span>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700">
                        {business.subscriptionStatus
                          ? subscriptionStatusLabel(business.subscriptionStatus)
                          : "No subscription"}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{business.memberCount}</td>
                      <td className="px-4 py-3 text-xs text-slate-500">
                        {formatDate(business.createdAt)}
                      </td>
                      <td className="px-5 py-3 text-right">
                        <Link
                          href={`/admin/businesses/${business.id}`}
                          className={buttonVariants({ variant: "outline", size: "sm" })}
                        >
                          Manage
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
