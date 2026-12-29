import "server-only";
import { NextResponse } from "next/server";
import { isAuthConfigError } from "@/lib/auth";
import { getBusinessAccess, getCurrentUser, type BusinessAccess } from "@/lib/auth/guards";
import type { AuthUser } from "@/lib/auth/types";
import { checkAiQuota, getEffectivePlan, planHasFeature } from "@/lib/billing/plans";
import { UUID_REGEX } from "@/lib/validation/common";
import { checkAiRateLimit, type AiRateLimitScope } from "./rate-limit";

export type AiRouteContext =
  | { ok: true; user: AuthUser; access: BusinessAccess }
  | { ok: false; response: NextResponse };

export type AiRouteOptions = {
  /** At least one of these plan feature flags must be enabled. */
  anyFeature?: string[];
  /** Consume AI quota (chat, marketing generation, AI actions). */
  consume?: boolean;
};

export async function requireAiRouteContext(
  businessId: string,
  options: AiRouteOptions = {},
): Promise<AiRouteContext> {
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

    const effective = await getEffectivePlan(user.id, businessId);
    if (!effective || !effective.isEffective) {
      return {
        ok: false,
        response: NextResponse.json(
          {
            error:
              "AI tools are unavailable because this workspace has no active plan. Choose a plan in Subscription settings.",
            code: "plan_required",
          },
          { status: 403 },
        ),
      };
    }

    if (options.anyFeature && options.anyFeature.length > 0) {
      const allowed = options.anyFeature.some((feature) => planHasFeature(effective.plan, feature));
      if (!allowed) {
        return {
          ok: false,
          response: NextResponse.json(
            {
              error: `Your ${effective.plan.name} plan does not include this AI feature. Upgrade in Subscription settings.`,
              code: "plan_feature",
            },
            { status: 403 },
          ),
        };
      }
    }

    if (options.consume) {
      const quota = await checkAiQuota(user.id, businessId);
      if (!quota.allowed) {
        return {
          ok: false,
          response: NextResponse.json(
            { error: quota.message ?? "AI usage limit reached.", code: "ai_quota_exceeded" },
            { status: 402 },
          ),
        };
      }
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
