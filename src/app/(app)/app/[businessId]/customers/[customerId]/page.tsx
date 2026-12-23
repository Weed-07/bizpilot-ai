import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowLeft,
  FileText,
  MessageSquare,
  ReceiptText,
  UserRound,
} from "lucide-react";
import { CustomerForm } from "@/components/customers/customer-form";
import { InteractionForm } from "@/components/customers/interaction-form";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { getCustomerDetail } from "@/lib/customers/queries";
import { SALE_STATUS_LABELS } from "@/lib/operations";
import { cn, formatAmount, formatDate, formatDateTime } from "@/lib/utils";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Customer profile" };

const SEGMENT_LABELS: Record<string, string> = {
  new: "New",
  active: "Active",
  at_risk: "At risk",
  dormant: "Dormant",
  vip: "VIP",
};

const INTERACTION_LABELS: Record<string, string> = {
  note: "Note",
  call: "Phone call",
  email: "Email",
  meeting: "Meeting",
  follow_up: "Follow-up",
  other: "Other",
};

export default async function CustomerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string; customerId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { businessId, customerId } = await params;
  const query = await searchParams;
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("customers.view")) notFound();

  const detail = await getCustomerDetail(user.id, businessId, customerId);
  if (!detail) notFound();
  const { customer, sales, invoices, interactions } = detail;
  const currency = access.business.currency.trim();
  const basePath = `/app/${businessId}`;
  const canManage = access.can("customers.manage");

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Customer profile</p>
          <div className="mt-1.5 flex flex-wrap items-center gap-3">
            <h1 className="text-2xl font-semibold tracking-tight text-navy-900 sm:text-3xl">{customer.name}</h1>
            <span className="rounded-full bg-brand-50 px-2.5 py-0.5 text-xs font-semibold text-brand-700">
              {SEGMENT_LABELS[customer.segment] ?? customer.segment}
            </span>
            {!customer.isActive ? (
              <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-xs font-semibold text-slate-600">
                Archived
              </span>
            ) : null}
          </div>
          <p className="mt-2 text-sm text-slate-600">
            {customer.customerReference ? `${customer.customerReference} · ` : ""}
            Registered {formatDate(customer.createdAt)}
            {customer.phone ? ` · ${customer.phone}` : ""}
            {customer.email ? ` · ${customer.email}` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link
            href={`${basePath}/customers`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            <ArrowLeft aria-hidden="true" className="h-4 w-4" />
            All customers
          </Link>
          {access.can("sales.manage") ? (
            <Link href={`${basePath}/sales/new`} className={buttonVariants({ size: "sm" })}>
              <ReceiptText aria-hidden="true" className="h-4 w-4" />
              Record sale
            </Link>
          ) : null}
        </div>
      </div>

      {query.created === "1" ? <Alert variant="success">Customer profile created.</Alert> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[
          { label: "Total spent", value: formatAmount(customer.totalSpent, currency) },
          { label: "Purchases", value: String(customer.purchaseCount) },
          {
            label: "Outstanding balance",
            value: formatAmount(customer.outstandingBalance, currency),
            highlight: customer.outstandingBalance > 0,
          },
          {
            label: "Last purchase",
            value: customer.lastPurchaseAt ? formatDate(customer.lastPurchaseAt) : "No purchases yet",
          },
        ].map((item) => (
          <Card key={item.label}>
            <CardContent className="p-5">
              <p className="text-xs font-medium uppercase tracking-wide text-slate-500">{item.label}</p>
              <p
                className={cn(
                  "mt-2 text-xl font-semibold tracking-tight",
                  item.highlight ? "text-amber-700" : "text-navy-900",
                )}
              >
                {item.value}
              </p>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.3fr_0.7fr]">
        <div className="space-y-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <FileText aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Purchase history
              </CardTitle>
              <CardDescription>Sales linked to this customer.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {sales.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-slate-500">No sales recorded for this customer yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left text-sm">
                    <thead>
                      <tr className="border-y border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-2.5 font-semibold">Sale</th>
                        <th className="px-4 py-2.5 font-semibold">Date</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Paid</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Balance</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {sales.map((sale) => (
                        <tr key={sale.id} className="border-b border-slate-100 last:border-0">
                          <td className="px-4 py-2.5">
                            <Link
                              href={`${basePath}/sales/${sale.id}`}
                              className="font-mono text-xs font-semibold text-brand-700 hover:underline"
                            >
                              {sale.saleNumber}
                            </Link>
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-500">{formatDateTime(sale.soldAt)}</td>
                          <td className="px-4 py-2.5 text-right font-medium text-navy-900">
                            {formatAmount(sale.total, currency)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-slate-600">
                            {formatAmount(sale.paid, currency)}
                          </td>
                          <td
                            className={cn(
                              "px-4 py-2.5 text-right font-medium",
                              sale.balance > 0 ? "text-amber-700" : "text-slate-500",
                            )}
                          >
                            {formatAmount(sale.balance, currency)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-xs text-slate-600">
                            {SALE_STATUS_LABELS[sale.status] ?? sale.status}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle>Invoices</CardTitle>
              <CardDescription>Invoices addressed to this customer.</CardDescription>
            </CardHeader>
            <CardContent className="p-0">
              {invoices.length === 0 ? (
                <p className="px-6 pb-6 text-sm text-slate-500">No invoices for this customer yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[620px] text-left text-sm">
                    <thead>
                      <tr className="border-y border-slate-200 bg-slate-50/70 text-xs uppercase tracking-wide text-slate-500">
                        <th className="px-4 py-2.5 font-semibold">Invoice</th>
                        <th className="px-4 py-2.5 font-semibold">Issued</th>
                        <th className="px-4 py-2.5 font-semibold">Due</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Total</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Balance</th>
                        <th className="px-4 py-2.5 text-right font-semibold">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {invoices.map((invoice) => (
                        <tr key={invoice.id} className="border-b border-slate-100 last:border-0">
                          <td className="px-4 py-2.5 font-mono text-xs font-semibold text-navy-900">
                            {invoice.invoiceNumber}
                          </td>
                          <td className="px-4 py-2.5 text-xs text-slate-500">{invoice.issueDate}</td>
                          <td className="px-4 py-2.5 text-xs text-slate-500">{invoice.dueDate}</td>
                          <td className="px-4 py-2.5 text-right font-medium text-navy-900">
                            {formatAmount(invoice.total, currency)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-amber-700">
                            {formatAmount(invoice.balance, currency)}
                          </td>
                          <td className="px-4 py-2.5 text-right text-xs capitalize text-slate-600">
                            {invoice.status.replaceAll("_", " ")}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <MessageSquare aria-hidden="true" className="h-5 w-5 text-brand-600" />
                Interaction history
              </CardTitle>
              <CardDescription>Calls, meetings, emails, and notes logged for this customer.</CardDescription>
            </CardHeader>
            <CardContent>
              {interactions.length === 0 ? (
                <p className="rounded-xl border border-dashed border-slate-300 px-4 py-6 text-center text-sm text-slate-500">
                  No interactions recorded yet.
                </p>
              ) : (
                <ol className="space-y-3">
                  {interactions.map((interaction) => (
                    <li key={interaction.id} className="rounded-xl border border-slate-200 px-3.5 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <p className="text-sm font-semibold text-navy-900">
                          {INTERACTION_LABELS[interaction.interactionType] ?? interaction.interactionType}
                          {interaction.subject ? ` · ${interaction.subject}` : ""}
                        </p>
                        <span className="text-xs text-slate-500">{formatDateTime(interaction.occurredAt)}</span>
                      </div>
                      <p className="mt-1 whitespace-pre-line text-sm leading-relaxed text-slate-600">
                        {interaction.notes}
                      </p>
                      {interaction.createdByName ? (
                        <p className="mt-1 text-[11px] text-slate-400">Recorded by {interaction.createdByName}</p>
                      ) : null}
                    </li>
                  ))}
                </ol>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-5">
          {canManage ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MessageSquare aria-hidden="true" className="h-5 w-5 text-brand-600" />
                  Log interaction
                </CardTitle>
                <CardDescription>Add a note about a call, meeting, or follow-up.</CardDescription>
              </CardHeader>
              <CardContent>
                <InteractionForm businessId={businessId} customerId={customer.id} />
              </CardContent>
            </Card>
          ) : null}

          {customer.notes ? (
            <Card>
              <CardHeader>
                <CardTitle>Notes</CardTitle>
              </CardHeader>
              <CardContent>
                <p className="whitespace-pre-line text-sm leading-relaxed text-slate-600">{customer.notes}</p>
              </CardContent>
            </Card>
          ) : null}

          {canManage ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <UserRound aria-hidden="true" className="h-5 w-5 text-brand-600" />
                  Edit profile
                </CardTitle>
                <CardDescription>Update contact information, reference, address, and notes.</CardDescription>
              </CardHeader>
              <CardContent>
                <CustomerForm businessId={businessId} customer={customer} />
              </CardContent>
            </Card>
          ) : (
            <Card>
              <CardHeader>
                <CardTitle>Contact &amp; address</CardTitle>
              </CardHeader>
              <CardContent className="space-y-2 text-sm">
                <p className="text-slate-600">{customer.address ?? "No address on file"}</p>
                <p className="text-slate-600">
                  {[customer.city, customer.country].filter(Boolean).join(", ") || "No city or country on file"}
                </p>
              </CardContent>
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
