import { readFile } from "fs/promises";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthAdapter, isAuthConfigError } from "@/lib/auth";
import { getBusinessAccess } from "@/lib/auth/guards";
import { logoMimeForExtension } from "@/lib/storage";
import { localProductImagePath } from "@/lib/storage/product-images";
import { UUID_REGEX } from "@/lib/validation/common";

export const dynamic = "force-dynamic";

const FILENAME_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/i;

function notFound() {
  return new NextResponse("Not found", { status: 404 });
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ businessId: string; filename: string }> },
) {
  const { businessId, filename } = await context.params;
  if (!UUID_REGEX.test(businessId) || !FILENAME_PATTERN.test(filename)) {
    return notFound();
  }

  let adapter;
  try {
    adapter = getAuthAdapter();
  } catch (error) {
    if (isAuthConfigError(error)) {
      return new NextResponse("Authentication is not configured", { status: 503 });
    }
    throw error;
  }
  if (adapter.provider !== "local") return notFound();

  let user;
  try {
    user = await adapter.getCurrentUser();
  } catch {
    return new NextResponse("Authentication unavailable", { status: 503 });
  }
  if (!user) return new NextResponse("Unauthorized", { status: 401 });

  try {
    const access = await getBusinessAccess(user.id, businessId);
    if (!access || (!access.can("products.view") && !access.can("inventory.view"))) {
      return notFound();
    }
  } catch {
    return notFound();
  }

  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const contentType = logoMimeForExtension(ext);
  if (!contentType) return notFound();

  try {
    const file = await readFile(localProductImagePath(businessId, filename));
    return new NextResponse(new Uint8Array(file), {
      status: 200,
      headers: {
        "Content-Type": contentType,
        "Content-Length": String(file.byteLength),
        "Cache-Control": "private, max-age=3600",
        "Content-Disposition": "inline",
        "X-Content-Type-Options": "nosniff",
      },
    });
  } catch {
    return notFound();
  }
}
