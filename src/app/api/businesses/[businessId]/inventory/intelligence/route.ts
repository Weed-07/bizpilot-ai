import { NextResponse, type NextRequest } from "next/server";
import { isAuthConfigError } from "@/lib/auth";
import { getBusinessAccess, getCurrentUser } from "@/lib/auth/guards";
import { withUserContext } from "@/lib/db/tenant";
import { computeInventoryIntelligence } from "@/lib/inventory/intelligence";
import { UUID_REGEX } from "@/lib/validation/common";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ businessId: string }> },
) {
  const { businessId } = await context.params;
  if (!UUID_REGEX.test(businessId)) {
    return NextResponse.json({ error: "Invalid business." }, { status: 400 });
  }

  try {
    const user = await getCurrentUser();
    if (!user) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });
    const access = await getBusinessAccess(user.id, businessId);
    if (!access) return NextResponse.json({ error: "Not found." }, { status: 404 });
    if (!access.can("inventory.view") && !access.can("products.view")) {
      return NextResponse.json({ error: "Forbidden." }, { status: 403 });
    }
    const data = await withUserContext(user.id, (tx) =>
      computeInventoryIntelligence(tx, businessId),
    );
    return NextResponse.json(data, {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    if (isAuthConfigError(error)) {
      return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    }
    console.error("[bizpilot:intelligence] request failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Could not analyze inventory right now." }, { status: 500 });
  }
}
