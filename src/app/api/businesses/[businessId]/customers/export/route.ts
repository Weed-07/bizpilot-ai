import { NextResponse, type NextRequest } from "next/server";
import { isAuthConfigError } from "@/lib/auth";
import { getBusinessAccess, getCurrentUser } from "@/lib/auth/guards";
import { listCustomers } from "@/lib/customers/queries";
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

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ businessId: string }> },
) {
  const { businessId } = await context.params;
  if (!UUID_REGEX.test(businessId)) {
    return new NextResponse("Invalid business", { status: 400 });
  }
  try {
    const user = await getCurrentUser();
    if (!user) return new NextResponse("Unauthorized", { status: 401 });
    const access = await getBusinessAccess(user.id, businessId);
    if (!access) return new NextResponse("Not found", { status: 404 });
    if (!access.can("customers.view")) {
      return new NextResponse("Forbidden", { status: 403 });
    }
    const search = request.nextUrl.searchParams.get("q") ?? "";
    const segment = request.nextUrl.searchParams.get("segment") ?? "all";
    const customers = await listCustomers(user.id, businessId, { q: search, segment });

    const header = [
      "Customer reference",
      "Full name",
      "Phone",
      "Email",
      "Address",
      "City",
      "Country",
      "Segment",
      "Registration date",
      "Purchases",
      "Total spent",
      "Outstanding balance",
      "Last purchase",
      "Interactions",
      "Notes",
    ];
    const lines = [header.map(csvCell).join(",")];
    for (const customer of customers) {
      lines.push(
        [
          customer.customerReference,
          customer.name,
          customer.phone,
          customer.email,
          customer.address,
          customer.city,
          customer.country,
          customer.segment,
          customer.createdAt.slice(0, 10),
          customer.purchaseCount,
          customer.totalSpent.toFixed(2),
          customer.outstandingBalance.toFixed(2),
          customer.lastPurchaseAt ? customer.lastPurchaseAt.slice(0, 10) : "",
          customer.interactionCount,
          customer.notes,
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
        "Content-Disposition": `attachment; filename="customers-${businessId.slice(0, 8)}.csv"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    if (isAuthConfigError(error)) {
      return new NextResponse("Authentication is not configured", { status: 503 });
    }
    console.error("[bizpilot:customers-export] failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return new NextResponse("Could not export customers", { status: 500 });
  }
}
