import type { Metadata } from "next";
import Link from "next/link";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { AdminErrorForm } from "@/components/platform/admin-error-form";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requirePlatformAdmin } from "@/lib/platform/authorization";
import { listPlatformErrors } from "@/lib/platform/queries";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Errors · Platform admin" };

function severityTone(severity: string) {
  if (severity === "critical") return "bg-red-50 text-red-700";
  if (severity === "warning") return "bg-amber-50 text-amber-700";
  return "bg-rose-50 text-rose-700";
}

export default async function AdminErrorsPage() {
  const admin = await requirePlatformAdmin();
  const errors = await listPlatformErrors(admin.id);
  const unresolved = errors.filter((error) => !error.resolvedAt).length;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Platform admin</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
          Platform errors
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          Server-side failures captured from actions and AI routes. {unresolved} unresolved of{" "}
          {errors.length} recorded.
        </p>
      </div>

      {errors.length === 0 ? (
        <EmptyState
          icon={<CheckCircle2 aria-hidden="true" className="h-5 w-5" />}
          title="No errors recorded"
          description="When server actions or AI routes fail, sanitized error records appear here for follow-up."
        />
      ) : (
        <ul className="space-y-4">
          {errors.map((item) => (
            <li key={item.id}>
              <Card className={item.resolvedAt ? "opacity-80" : undefined}>
                <CardContent className="space-y-3 p-5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${severityTone(item.severity)}`}
                        >
                          <AlertTriangle aria-hidden="true" className="h-3 w-3" />
                          {item.severity}
                        </span>
                        <h2 className="text-sm font-semibold text-navy-900">{item.source}</h2>
                        {item.errorCode ? (
                          <span className="rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-600">
                            {item.errorCode}
                          </span>
                        ) : null}
                        {item.resolvedAt ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
                            Resolved
                          </span>
                        ) : null}
                      </div>
                      <p className="mt-2 break-words text-sm leading-relaxed text-slate-700">
                        {item.message}
                      </p>
                      <p className="mt-1 text-xs text-slate-500">
                        {formatDateTime(item.createdAt)}
                        {item.businessId && item.businessName ? (
                          <>
                            {" · "}
                            <Link
                              href={`/admin/businesses/${item.businessId}`}
                              className="font-medium text-brand-700 hover:text-brand-800"
                            >
                              {item.businessName}
                            </Link>
                          </>
                        ) : null}
                        {item.userEmail ? ` · ${item.userEmail}` : ""}
                      </p>
                    </div>
                    <div className="shrink-0">
                      <AdminErrorForm errorId={item.id} resolved={Boolean(item.resolvedAt)} />
                    </div>
                  </div>

                  {Object.keys(item.details).length > 0 ? (
                    <details className="rounded-xl border border-slate-200 bg-slate-50/60">
                      <summary className="cursor-pointer select-none px-4 py-2 text-xs font-semibold text-slate-600">
                        Technical details
                      </summary>
                      <pre className="overflow-x-auto border-t border-slate-200 px-4 py-3 text-[11px] leading-relaxed text-slate-600">
                        {JSON.stringify(item.details, null, 2)}
                      </pre>
                    </details>
                  ) : null}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
