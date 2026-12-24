import { cn } from "@/lib/utils";
import { INVOICE_STATUS_LABELS } from "@/lib/invoices/queries";

const STYLES: Record<string, string> = {
  draft: "bg-slate-100 text-slate-600",
  pending: "bg-amber-50 text-amber-700",
  partially_paid: "bg-sky-50 text-sky-700",
  paid: "bg-emerald-50 text-emerald-700",
  overdue: "bg-red-50 text-red-700",
  cancelled: "bg-slate-200 text-slate-600",
  sent: "bg-amber-50 text-amber-700",
  void: "bg-slate-200 text-slate-600",
};

export function InvoiceStatusBadge({
  status,
  className,
}: {
  status: string;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-0.5 text-[11px] font-semibold",
        STYLES[status] ?? "bg-slate-100 text-slate-600",
        className,
      )}
    >
      {INVOICE_STATUS_LABELS[status] ?? status}
    </span>
  );
}
