import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { isAuthConfigError } from "@/lib/auth";
import {
  deleteConversation,
  getConversationDetail,
  renameConversation,
} from "@/lib/ai/conversations";
import { enforceAiRateLimit, firstIssue, readJsonBody, requireAiRouteContext } from "@/lib/ai/http";
import { UUID_REGEX } from "@/lib/validation/common";
import { aiConversationRenameSchema } from "@/lib/validation/ai";

export const dynamic = "force-dynamic";

const paramsSchema = z.object({
  businessId: z.string().regex(UUID_REGEX, "Invalid business."),
  conversationId: z.string().regex(UUID_REGEX, "Invalid conversation."),
});

export async function GET(
  _request: NextRequest,
  context: { params: Promise<{ businessId: string; conversationId: string }> },
) {
  let rawParams: { businessId: string; conversationId: string };
  try {
    rawParams = await context.params;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const ctx = await requireAiRouteContext(rawParams.businessId, {
      anyFeature: ["limited_ai", "ai_assistant", "advanced_ai"],
    });
    if (!ctx.ok) return ctx.response;
    const parsedParams = paramsSchema.safeParse(rawParams);
    if (!parsedParams.success) {
      return NextResponse.json({ error: firstIssue(parsedParams.error) }, { status: 400 });
    }
    const limited = enforceAiRateLimit("conversations", ctx.user.id, rawParams.businessId);
    if (limited) return limited;
    const detail = await getConversationDetail(
      ctx.user.id,
      rawParams.businessId,
      parsedParams.data.conversationId,
    );
    if (!detail) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }
    return NextResponse.json(detail, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    if (isAuthConfigError(error)) {
      return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    }
    console.error("[bizpilot:ai-conversations] detail failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Could not load the conversation right now." }, { status: 500 });
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ businessId: string; conversationId: string }> },
) {
  let rawParams: { businessId: string; conversationId: string };
  try {
    rawParams = await context.params;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const ctx = await requireAiRouteContext(rawParams.businessId, {
      anyFeature: ["limited_ai", "ai_assistant", "advanced_ai"],
    });
    if (!ctx.ok) return ctx.response;
    const parsedParams = paramsSchema.safeParse(rawParams);
    if (!parsedParams.success) {
      return NextResponse.json({ error: firstIssue(parsedParams.error) }, { status: 400 });
    }
    const limited = enforceAiRateLimit("conversations", ctx.user.id, rawParams.businessId);
    if (limited) return limited;
    const body = await readJsonBody(request);
    const parsed = aiConversationRenameSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
    }
    const conversation = await renameConversation(
      ctx.user.id,
      rawParams.businessId,
      parsedParams.data.conversationId,
      parsed.data.title,
    );
    if (!conversation) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }
    return NextResponse.json({ conversation });
  } catch (error) {
    if (isAuthConfigError(error)) {
      return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    }
    console.error("[bizpilot:ai-conversations] rename failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Could not rename the conversation right now." }, { status: 500 });
  }
}

export async function DELETE(
  _request: NextRequest,
  context: { params: Promise<{ businessId: string; conversationId: string }> },
) {
  let rawParams: { businessId: string; conversationId: string };
  try {
    rawParams = await context.params;
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  try {
    const ctx = await requireAiRouteContext(rawParams.businessId, {
      anyFeature: ["limited_ai", "ai_assistant", "advanced_ai"],
    });
    if (!ctx.ok) return ctx.response;
    const parsedParams = paramsSchema.safeParse(rawParams);
    if (!parsedParams.success) {
      return NextResponse.json({ error: firstIssue(parsedParams.error) }, { status: 400 });
    }
    const limited = enforceAiRateLimit("conversations", ctx.user.id, rawParams.businessId);
    if (limited) return limited;
    const deleted = await deleteConversation(
      ctx.user.id,
      rawParams.businessId,
      parsedParams.data.conversationId,
    );
    if (!deleted) {
      return NextResponse.json({ error: "Conversation not found." }, { status: 404 });
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (isAuthConfigError(error)) {
      return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    }
    console.error("[bizpilot:ai-conversations] delete failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json({ error: "Could not delete the conversation right now." }, { status: 500 });
  }
}
