import { NextResponse, type NextRequest } from "next/server";
import { isAuthConfigError } from "@/lib/auth";
import { logAiAudit } from "@/lib/ai/audit";
import { enforceAiRateLimit, firstIssue, readJsonBody, requireAiRouteContext } from "@/lib/ai/http";
import { generateMarketingCopy } from "@/lib/ai/marketing";
import { AiToolError } from "@/lib/ai/tools";
import { marketingGenerateSchema } from "@/lib/validation/ai";

export const dynamic = "force-dynamic";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ businessId: string }> },
) {
  const { businessId } = await context.params;
  try {
    const ctx = await requireAiRouteContext(businessId, {
      anyFeature: ["advanced_ai"],
      consume: true,
    });
    if (!ctx.ok) return ctx.response;
    const limited = enforceAiRateLimit("marketing", ctx.user.id, businessId);
    if (limited) return limited;

    const body = await readJsonBody(request);
    const parsed = marketingGenerateSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: firstIssue(parsed.error) }, { status: 400 });
    }
    const input = parsed.data;
    const result = await generateMarketingCopy({
      userId: ctx.user.id,
      access: ctx.access,
      request: input,
    });

    await logAiAudit({
      userId: ctx.user.id,
      businessId,
      action: "ai.marketing.generated",
      entityType: "business",
      entityId: businessId,
      metadata: {
        outputType: input.outputType,
        objective: input.objective,
        language: input.language,
        tone: input.tone,
        platform: input.platform,
        productId: result.facts.product?.id ?? null,
        provider: result.copy.provider,
        model: result.copy.model ?? null,
        variant: input.variant ?? 0,
        sentAutomatically: false,
      },
    });

    return NextResponse.json(
      {
        content: result.copy.content,
        provider: result.copy.provider,
        providerLabel: result.copy.providerLabel,
        model: result.copy.model ?? null,
        product: result.facts.product
          ? { id: result.facts.product.id, name: result.facts.product.name }
          : null,
        variant: input.variant ?? 0,
        sentAutomatically: false,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    if (isAuthConfigError(error)) {
      return NextResponse.json({ error: "Authentication is not configured." }, { status: 503 });
    }
    if (error instanceof AiToolError) {
      if (error.code === "not_found") {
        return NextResponse.json({ error: error.message }, { status: 404 });
      }
      if (error.code === "forbidden") {
        return NextResponse.json(
          { error: "Your role does not include permission to use that product." },
          { status: 403 },
        );
      }
    }
    console.error("[bizpilot:ai-marketing] generation failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return NextResponse.json(
      { error: "Could not generate marketing copy right now. No message was sent." },
      { status: 500 },
    );
  }
}
