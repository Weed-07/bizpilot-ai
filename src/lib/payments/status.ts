import type { InvoiceStatus } from "@/lib/invoices/queries";

export function computeOutstandingStatus(input: {
  dueDate: string;
  total: number;
  paid: number;
  today: string;
}): Extract<InvoiceStatus, "pending" | "partially_paid" | "paid" | "overdue"> {
  const balance = Math.round((input.total - input.paid + Number.EPSILON) * 100) / 100;
  if (balance <= 0.004) return "paid";
  if (input.dueDate < input.today) return "overdue";
  if (input.paid > 0.004) return "partially_paid";
  return "pending";
}
