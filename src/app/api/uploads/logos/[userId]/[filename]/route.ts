import { readFile } from "fs/promises";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthAdapter, isAuthConfigError } from "@/lib/auth";
import {
  localLogoFilePath,
  logoMimeForExtension,
} from "@/lib/storage";
import { UUID_REGEX } from "@/lib/validation/common";

export const dynamic = "force-dynamic";

const FILENAME_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$/i;

function notFound() {
  return new NextResponse("Not found", { status: 404 });
}

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ userId: string; filename: string }> },
) {
  const { userId, filename } = await context.params;

  if (!UUID_REGEX.test(userId) || !FILENAME_PATTERN.test(filename)) {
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
  if (!user || !user.emailVerified) {
    return new NextResponse("Unauthorized", { status: 401 });
  }

  const ext = filename.split(".").pop()?.toLowerCase() ?? "";
  const contentType = logoMimeForExtension(ext);
  if (!contentType) return notFound();

  try {
    const file = await readFile(localLogoFilePath(userId, filename));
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
