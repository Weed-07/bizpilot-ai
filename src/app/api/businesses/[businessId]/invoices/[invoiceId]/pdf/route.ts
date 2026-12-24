import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getBusinessAccess, getCurrentUser } from "@/lib/auth/guards";
import { todayInTimeZone } from "@/lib/date-range";
import {
  getBusinessInvoiceIdentity,
  getInvoiceDetail,
  INVOICE_STATUS_LABELS,
} from "@/lib/invoices/queries";
import { paymentMethodLabel } from "@/lib/operations";
import { pdfResponse, type PdfLine } from "@/lib/pdf/simple-pdf";
import { UUID_REGEX } from "@/lib/validation/common";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({
  businessId: z.string().regex(UUID_REGEX),
  invoiceId: z.string().regex(UUID_REGEX),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ businessId: string; invoiceId: string }> },
) {
  const parsed = paramsSchema.safeParse(await context.params);
  if (!parsed.success) return new NextResponse("Invalid request", { status: 400 });
  const { businessId, invoiceId } = parsed.data;

  const user = await getCurrentUser();
  if (!user) return new NextResponse("Unauthorized", { status: 401 });
  const access = await getBusinessAccess(user.id, businessId);
  if (!access) return new NextResponse("Not found", { status: 404 });
  if (!access.can("invoices.view")) return new NextResponse("Forbidden", { status: 403 });

  const today = todayInTimeZone(access.business.timezone);
  const [detail, identity] = await Promise.all([
    getInvoiceDetail(user.id, businessId, invoiceId, today),
    getBusinessInvoiceIdentity(user.id, businessId),
  ]);
  if (!detail) return new NextResponse("Not found", { status: 404 });

  const { invoice, items, payments } = detail;
  const currency = invoice.currency || access.business.currency.trim();
  const money = (amount: number) => `${currency} ${amount.toFixed(2)}`;
  const canPayments = access.can("payments.view");
  const lines: PdfLine[] = [];

  lines.push({ text: identity?.name ?? access.business.name, bold: true, size: 18, spacing: 24 });
  if (identity?.address) lines.push({ text: identity.address, size: 9 });
  if (identity && (identity.city || identity.country)) {
    lines.push({ text: [identity.city, identity.country].filter(Boolean).join(", "), size: 9 });
  }
  if (identity?.contactEmail || identity?.contactPhone) {
    lines.push({
      text: [identity?.contactEmail, identity?.contactPhone].filter(Boolean).join(" · "),
      size: 9,
      spacing: 18,
    });
  }

  lines.push({ text: `INVOICE ${invoice.invoiceNumber}`, bold: true, size: 15, spacing: 22 });
  lines.push({ text: `Status: ${INVOICE_STATUS_LABELS[invoice.status] ?? invoice.status}`, size: 10 });
  lines.push({ text: `Issue date: ${invoice.issueDate}    Due date: ${invoice.dueDate}`, size: 10 });
  lines.push({ text: `Customer: ${invoice.customerName ?? "Walk-in / no customer"}`, size: 10, spacing: 18 });
  lines.push({ text: "Line items", bold: true, size: 11, spacing: 18 });

  items.forEach((item, index) => {
    lines.push({
      text: `${index + 1}. ${item.description} — ${item.quantity} × ${money(item.unitPrice)}${
        item.discount > 0 ? ` − discount ${money(item.discount)}` : ""
      }${item.taxRate > 0 ? ` + tax ${item.taxRate}%` : ""} = ${money(item.lineTotal)}`,
      size: 9.5,
    });
  });

  lines.push({ text: "", spacing: 10 });
  lines.push({ text: `Subtotal: ${money(invoice.subtotal)}`, size: 10 });
  lines.push({ text: `Discounts: -${money(invoice.discountTotal)}`, size: 10 });
  lines.push({ text: `Tax: ${money(invoice.taxTotal)}`, size: 10 });
  lines.push({ text: `Total: ${money(invoice.total)}`, bold: true, size: 11 });
  if (canPayments) {
    lines.push({ text: `Paid: ${money(invoice.paid)}    Balance: ${money(invoice.balance)}`, bold: true, size: 10 });
  }
  if (invoice.cancelledReason) {
    lines.push({ text: `Cancellation reason: ${invoice.cancelledReason}`, size: 9 });
  }
  if (invoice.notes) {
    lines.push({ text: "", spacing: 8 });
    lines.push({ text: "Notes", bold: true, size: 10 });
    lines.push({ text: invoice.notes, size: 9 });
  }
  if (canPayments && payments.length > 0) {
    lines.push({ text: "", spacing: 8 });
    lines.push({ text: "Payments received", bold: true, size: 10 });
    for (const payment of payments) {
      lines.push({
        text: `${payment.paidAt.slice(0, 10)} · ${paymentMethodLabel(payment.method)}${
          payment.reference ? ` · ${payment.reference}` : ""
        } · ${money(payment.amount)}`,
        size: 9,
      });
    }
  }

  return pdfResponse(`invoice-${invoice.invoiceNumber}.pdf`, lines);
}
