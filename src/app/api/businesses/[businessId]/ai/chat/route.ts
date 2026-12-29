import { NextResponse, type NextRequest } from "next/server";
import { isAuthConfigError } from "@/lib/auth";
import { answerAssistantMessage } from "@/lib/ai/assistant";
import {
  ConversationNotFoundError,
  getConversationSummary,
  persistChatExchange,
} from "@/lib/ai/conversations";
import { enforceAiRateLimit, firstIssue, readJsonBody, requireAiRouteContext } from "@/lib/ai/http";
import { AiToolError } from "@/lib/ai/tools";
import { recordPlatformError } from "@/lib/platform/errors";
import { aiChatSchema } from "@/lib/validation/ai";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ businessId: string }> },
) {
  const { businessId } = await context.params;
  try {
    const ctx = await requireAiRouteContext(businessId, {
      anyFeature: ["limited_ai", "ai_assistant", "advanced_ai"],
      consume: true,
    });
    if (!ctx.ok) return ctx.response;
    const limited = enforceAiRateLimit("chat", ctx.user.id, businessId);
    if (limited) return limited;

    const body = await readJsonBody(request);
    const parsed = aiChatSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
    }
    const input = parsed.data;

    if (input.conversationId) {
      const existing = await getConversationSummary(ctx.user.id, businessId, input.conversationId);
      if (!existing) {
        return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
      }
    }

    const answer = await answerAssistantMessage({
      userId: ctx.user.id,
      access: ctx.access,
      userLocale: ctx.user.locale,
      message: input.message,
      language: input.language,
      productId: input.productId,
    });

    const stored = await persistChatExchange({
      userId: ctx.user.id,
      businessId,
      conversationId: input.conversationId,
      userContent: input.message,
      assistantContent: answer.content,
      assistantMetadata: answer.metadata,
      language: answer.metadata.language ?? input.language ?? "en",
      intent: answer.intent,
      provider: answer.provider,
    });

    return NextResponse.json(stored, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (isAuthConfigError(error)) {
      return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    }
    if (error instanceof ConversationNotFoundError) {
      return NextResponse.json({ error: error.message }, { status: 404 });
    }
    if (error instanceof AiToolError) {
      if (error.code === "not_found") {
        return NextResponse.json({ error: error.message }, { status: 404 });
      }
      if (error.code === "forbidden") {
        return NextResponse.json({ error: error.message }, { status: 403 });
      }
    }
    if (error instanceof Error && error.message.includes("ai_quota_exceeded")) {
      return NextResponse.json(
        { error: "Monthly AI message limit reached. Upgrade your plan or wait until next month.", code: "ai_quota_exceeded" },
        { status: 402 },
      );
    }
    await recordPlatformError({ source: "api.ai.chat", error, businessId });
    return NextResponse.json(
      { error: "The assistant could not answer right now. No business data was changed. Please try again." },
      { status: 500 },
    );
  }
}
