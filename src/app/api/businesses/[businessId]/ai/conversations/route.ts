import { NextResponse, type NextRequest } from "next/server";
import { isAuthConfigError } from "@/lib/auth";
import { createConversation, listConversations } from "@/lib/ai/conversations";
import { enforceAiRateLimit, firstIssue, readJsonBody, requireAiRouteContext } from "@/lib/ai/http";
import { aiConversationCreateSchema } from "@/lib/validation/ai";

export const dynamic = "force-dynamic";

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ businessId: string }> },
) {
  const { businessId } = await context.params;
  try {
    const ctx = await requireAiRouteContext(businessId, {
      anyFeature: ["limited_ai", "ai_assistant", "advanced_ai"],
    });
    if (!ctx.ok) return ctx.response;
    const limited = enforceAiRateLimit("conversations", ctx.user.id, businessId);
    if (limited) return limited;
    const conversations = await listConversations(ctx.user.id, businessId);
    return NextResponse.json(
      { conversations },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (isAuthConfigError(error)) {
      return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    }
    console.error("[bizpilot:ai-conversations] list failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Could not load conversations right now." }, { status: 500 });
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ businessId: string }> },
) {
  const { businessId } = await context.params;
  try {
    const ctx = await requireAiRouteContext(businessId, {
      anyFeature: ["limited_ai", "ai_assistant", "advanced_ai"],
    });
    if (!ctx.ok) return ctx.response;
    const limited = enforceAiRateLimit("conversations", ctx.user.id, businessId);
    if (limited) return limited;

    const body = await readJsonBody(request);
    const parsed = aiConversationCreateSchema.safeParse(body ?? {});
    if (!parsed.success) {
      return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
    }
    const conversation = await createConversation(
      ctx.user.id,
      businessId,
      parsed.data.title ?? "New conversation",
    );
    return NextResponse.json({ conversation }, { status: 201 });
  } catch (error) {
    if (isAuthConfigError(error)) {
      return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    }
    console.error("[bizpilot:ai-conversations] create failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Could not create a conversation right now." }, { status: 500 });
  }
}
