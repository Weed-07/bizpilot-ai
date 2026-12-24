import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isAuthConfigError } from "@/lib/auth";
import { getBusinessAccess, getCurrentUser } from "@/lib/auth/guards";
import { listExpenses } from "@/lib/expenses/queries";
import { paymentMethodLabel } from "@/lib/operations";
import { UUID_REGEX } from "@/lib/validation/common";

export const dynamic = "force-dynamic";

function csvCell(value: string | number | boolean | null | undefined): string {
  if (value === null || value === undefined) return "";
  const text = String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

const querySchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  category: z.string().trim().max(80).optional().default("all"),
  method: z.string().trim().max(30).optional().default("all"),
  from: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid from date.")
    .optional()
    .or(z.literal("")),
  to: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid to date.")
    .optional()
    .or(z.literal("")),
  archived: z.enum(["1"]).optional(),
});

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ businessId: string }> },
) {
  const { businessId } = await context.params;
  if (!UUID_REGEX.test(businessId)) {
    return new NextResponse("Invalid business", { status: 400 });
  }
  const rawQuery = Object.fromEntries(request.nextUrl.searchParams.entries());
  const parsed = querySchema.safeParse(rawQuery);
  if (!parsed.success) {
    return new NextResponse("Invalid filters", { status: 400 });
  }
  try {
    const user = await getCurrentUser();
    if (!user) return new NextResponse("Unauthorized", { status: 401 });
    const access = await getBusinessAccess(user.id, businessId);
    if (!access) return new NextResponse("Not found", { status: 404 });
    if (!access.can("expenses.view")) {
      return new NextResponse("Forbidden", { status: 403 });
    }
    const filters = parsed.data;
    const expenses = await listExpenses(user.id, businessId, {
      q: filters.q,
      category: filters.category,
      paymentMethod: filters.method,
      fromDate: filters.from || undefined,
      toDate: filters.to || undefined,
      includeArchived: filters.archived === "1",
      timeZone: access.business.timezone,
    });

    const header = [
      "Date",
      "Category",
      "Description",
      "Amount",
      "Currency",
      "Payment method",
      "Reference",
      "Notes",
      "Receipt",
      "Archived",
      "Created by",
      "Created at",
    ];
    const lines = [header.map(csvCell).join(",")];
    for (const expense of expenses) {
      lines.push(
        [
          expense.paidAt.slice(0, 10),
          expense.category,
          expense.description,
          expense.amount.toFixed(2),
          expense.currency,
          paymentMethodLabel(expense.paymentMethod),
          expense.reference,
          expense.notes,
          expense.receiptUrl ? "Yes" : "No",
          expense.archivedAt ? "Yes" : "No",
          expense.createdByName,
          expense.createdAt,
        ]
          .map(csvCell)
          .join(","),
      );
    }
    const csv = `\uFEFF${lines.join("\r\n")}\r\n`;
    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="expenses-${businessId.slice(0, 8)}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (isAuthConfigError(error)) {
      return new NextResponse("Authentication is not configured", { status: 503 });
    }
    console.error("[bizpilot:expenses-export] failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return new NextResponse("Could not export expenses", { status: 500 });
  }
}
