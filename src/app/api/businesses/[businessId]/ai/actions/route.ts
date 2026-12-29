import { NextResponse, type NextRequest } from "next/server";
import { isAuthConfigError } from "@/lib/auth";
import { AiActionError, resolvePendingAiAction } from "@/lib/ai/conversations";
import { enforceAiRateLimit, firstIssue, readJsonBody, requireAiRouteContext } from "@/lib/ai/http";
import { resolveDefaultAiLanguage } from "@/lib/ai/options";
import { aiActionSchema } from "@/lib/validation/ai";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ businessId: string }> },
) {
  const { businessId } = await context.params;
  try {
    const ctx = await requireAiRouteContext(businessId, {
      anyFeature: ["advanced_ai"],
    });
    if (!ctx.ok) return ctx.response;
    const limited = enforceAiRateLimit("actions", ctx.user.id, businessId);
    if (limited) return limited;

    const body = await readJsonBody(request);
    const parsed = aiActionSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
    }
    const input = parsed.data;

    const result = await resolvePendingAiAction({
      userId: ctx.user.id,
      businessId,
      conversationId: input.conversationId,
      messageId: input.messageId,
      decision: input.decision,
      can: ctx.access.can,
      fallbackLanguage: resolveDefaultAiLanguage(ctx.access.business.language, ctx.user.locale),
    });

    return NextResponse.json(result, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (isAuthConfigError(error)) {
      return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    }
    if (error instanceof AiActionError) {
      const status = error.code === "not_found" ? 404 : error.code === "forbidden" ? 403 : 409;
      return NextResponse.json({ error: error.message }, { status });
    }
    console.error("[bizpilot:ai-actions] request failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "The action could not be completed. Nothing was changed. Please try again." },
      { status: 500 },
    );
  }
}
