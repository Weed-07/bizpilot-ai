import "server-only";
import { NextResponse } from "next/server";
import { isAuthConfigError } from "@/lib/auth";
import { getBusinessAccess, getCurrentUser, type BusinessAccess } from "@/lib/auth/guards";
import type { AuthUser } from "@/lib/auth/types";
import { UUID_REGEX } from "@/lib/validation/common";
import { checkAiRateLimit, type AiRateLimitScope } from "./rate-limit";

export type AiRouteContext =
  | { ok: true; user: AuthUser; access: BusinessAccess }
  | { ok: false; response: NextResponse };

export async function requireAiRouteContext(businessId: string): Promise<AiRouteContext> {
  if (!UUID_REGEX.test(businessId)) {
    return { ok: false, response: NextResponse.json({ error: "Invalid business." }, { status: 400 }) };
  }
  try {
    const user = await getCurrentUser();
    if (!user) {
      return { ok: false, response: NextResponse.json({ error: "Unauthorized." }, { status: 401 }) };
    }
    const access = await getBusinessAccess(user.id, businessId);
    if (!access) {
      return { ok: false, response: NextResponse.json({ error: "Not found." }, { status: 404 }) };
    }
    if (!access.can("ai.use")) {
      return {
        ok: false,
        response: NextResponse.json(
          { error: "Your role does not include permission to use AI tools." },
          { status: 403 },
        ),
      };
    }
    return { ok: true, user, access };
  } catch (error) {
    if (isAuthConfigError(error)) {
      return {
        ok: false,
        response: NextResponse.json({ error: "Authentication is not configured." }, { status: 503 }),
      };
    }
    throw error;
  }
}

export function enforceAiRateLimit(
  scope: AiRateLimitScope,
  userId: string,
  businessId: string,
): NextResponse | null {
  const result = checkAiRateLimit(scope, userId, businessId);
  if (result.allowed) return null;
  return NextResponse.json(
    {
      error: `Too many AI requests. Please wait ${result.retryAfterSeconds} second${
        result.retryAfterSeconds === 1 ? "" : "s"
      } and try again.`,
    },
    {
      status: 429,
      headers: { "Retry-After": String(result.retryAfterSeconds) },
    },
  );
}

export async function readJsonBody(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function firstIssue(error: { issues?: Array<{ message?: string }> }): string {
  return error.issues?.[0]?.message ?? "Invalid request.";
}
