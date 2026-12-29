import type { Metadata } from "next";
import Link from "next/link";
import { LifeBuoy } from "lucide-react";
import { AdminSupportForm } from "@/components/platform/admin-support-form";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { requirePlatformAdmin } from "@/lib/platform/authorization";
import { listPlatformSupportRequests } from "@/lib/platform/queries";
import { formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Support · Platform admin" };

function priorityTone(priority: string) {
  if (priority === "urgent") return "bg-red-50 text-red-700";
  if (priority === "high") return "bg-amber-50 text-amber-700";
  if (priority === "low") return "bg-slate-100 text-slate-600";
  return "bg-blue-50 text-blue-700";
}

function statusTone(status: string) {
  if (status === "open") return "bg-amber-50 text-amber-700";
  if (status === "in_progress") return "bg-blue-50 text-blue-700";
  if (status === "resolved") return "bg-emerald-50 text-emerald-700";
  return "bg-slate-100 text-slate-600";
}

export default async function AdminSupportPage() {
  const admin = await requirePlatformAdmin();
  const requests = await listPlatformSupportRequests(admin.id);
  const openCount = requests.filter(
    (request) => request.status === "open" || request.status === "in_progress",
  ).length;

  return (
    <div className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Platform admin</p>
        <h1 className="mt-1.5 text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">
          Support requests
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-600">
          {requests.length} request{requests.length === 1 ? "" : "s"} submitted by workspace owners and
          administrators, {openCount} open or in progress. Updating a request notifies the requester in
          their workspace.
        </p>
      </div>

      {requests.length === 0 ? (
        <EmptyState
          icon={<LifeBuoy aria-hidden="true" className="h-5 w-5" />}
          title="No support requests yet"
          description="Support requests submitted from Subscription & billing will appear here."
        />
      ) : (
        <ul className="space-y-4">
          {requests.map((request) => (
            <li key={request.id}>
              <Card>
                <CardContent className="space-y-4 p-5">
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <h2 className="text-base font-semibold text-navy-900">{request.subject}</h2>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${statusTone(request.status)}`}
                        >
                          {request.status.replaceAll("_", " ")}
                        </span>
                        <span
                          className={`rounded-full px-2 py-0.5 text-[11px] font-semibold capitalize ${priorityTone(request.priority)}`}
                        >
                          {request.priority} priority
                        </span>
                      </div>
                      <p className="mt-1 text-xs text-slate-500">
                        {request.userFullName} ({request.userEmail})
                        {request.businessId && request.businessName ? (
                          <>
                            {" · "}
                            <Link
                              href={`/admin/businesses/${request.businessId}`}
                              className="font-medium text-brand-700 hover:text-brand-800"
                            >
                              {request.businessName}
                            </Link>
                          </>
                        ) : null}
                        {" · "}
                        {formatDateTime(request.createdAt)}
                      </p>
                    </div>
                  </div>

                  <p className="whitespace-pre-wrap rounded-xl bg-slate-50 px-4 py-3 text-sm leading-relaxed text-slate-700">
                    {request.body}
                  </p>

                  <AdminSupportForm
                    requestId={request.id}
                    status={request.status}
                    resolutionNotes={request.resolutionNotes}
                  />
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
