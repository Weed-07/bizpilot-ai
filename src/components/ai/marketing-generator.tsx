"use client";

import { useState, type FormEvent } from "react";
import {
  Check,
  Copy,
  Download,
  Megaphone,
  RefreshCw,
  Send,
  Sparkles,
} from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import {
  AI_LANGUAGES,
  MARKETING_OBJECTIVES,
  MARKETING_OUTPUT_TYPES,
  MARKETING_PLATFORMS,
  MARKETING_TONES,
  type AiLanguage,
  type AiPublicStatus,
  type MarketingObjective,
  type MarketingOutputType,
  type MarketingPlatform,
  type MarketingTone,
} from "@/lib/ai/options";
import type { AiProductOption } from "@/lib/ai/types";
import { cn, formatAmount } from "@/lib/utils";

type MarketingResult = {
  content: string;
  provider: "llm" | "local" | "local-fallback";
  providerLabel: string;
  model: string | null;
  product: { id: string; name: string } | null;
  variant: number;
  sentAutomatically: false;
};

type MarketingPayload = {
  productId?: string;
  targetAudience: string;
  objective: MarketingObjective;
  outputType: MarketingOutputType;
  language: AiLanguage;
  tone: MarketingTone;
  platform: MarketingPlatform;
  additionalDetails?: string;
  variant: number;
};

type ErrorBody = { error?: string };

export function MarketingGenerator({
  businessId,
  businessName,
  currency,
  defaultLanguage,
  aiStatus,
  products,
}: {
  businessId: string;
  businessName: string;
  currency: string;
  defaultLanguage: AiLanguage;
  aiStatus: AiPublicStatus;
  products: AiProductOption[];
}) {
  const [productId, setProductId] = useState("");
  const [targetAudience, setTargetAudience] = useState("");
  const [objective, setObjective] = useState<MarketingObjective>("increase_sales");
  const [outputType, setOutputType] = useState<MarketingOutputType>("social_caption");
  const [language, setLanguage] = useState<AiLanguage>(defaultLanguage);
  const [tone, setTone] = useState<MarketingTone>("friendly");
  const [platform, setPlatform] = useState<MarketingPlatform>("general");
  const [additionalDetails, setAdditionalDetails] = useState("");
  const [audienceError, setAudienceError] = useState<string | null>(null);
  const [result, setResult] = useState<MarketingResult | null>(null);
  const [editedContent, setEditedContent] = useState("");
  const [generating, setGenerating] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [failedPayload, setFailedPayload] = useState<MarketingPayload | null>(null);
  const [variant, setVariant] = useState(0);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">("idle");

  const selectedProduct = products.find((product) => product.id === productId) ?? null;
  const wordCount = editedContent.trim().length > 0 ? editedContent.trim().split(/\s+/).length : 0;

  function buildPayload(nextVariant: number): MarketingPayload | null {
    const audience = targetAudience.trim();
    if (audience.length < 2) {
      setAudienceError("Describe who this message is for.");
      return null;
    }
    if (audience.length > 160) {
      setAudienceError("Keep the audience under 160 characters.");
      return null;
    }
    const details = additionalDetails.trim();
    return {
      productId: productId || undefined,
      targetAudience: audience,
      objective,
      outputType,
      language,
      tone,
      platform,
      additionalDetails: details.length > 0 ? details : undefined,
      variant: nextVariant,
    };
  }

  async function runGeneration(payload: MarketingPayload) {
    setGenerating(true);
    setError(null);
    setFailedPayload(null);
    setCopyState("idle");
    try {
      const response = await fetch(`/api/businesses/${businessId}/ai/marketing/generate`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const body = (await response.json().catch(() => null)) as
        | (Partial<MarketingResult> & ErrorBody)
        | null;
      if (!response.ok || typeof body?.content !== "string" || body.content.trim().length === 0) {
        throw new Error(body?.error ?? "Could not generate marketing copy right now.");
      }
      const next: MarketingResult = {
        content: body.content,
        provider:
          body.provider === "llm" || body.provider === "local-fallback" ? body.provider : "local",
        providerLabel: typeof body.providerLabel === "string" ? body.providerLabel : "AI engine",
        model: typeof body.model === "string" ? body.model : null,
        product: body.product && typeof body.product.id === "string" && typeof body.product.name === "string"
          ? { id: body.product.id, name: body.product.name }
          : null,
        variant: typeof body.variant === "number" ? body.variant : payload.variant,
        sentAutomatically: false,
      };
      setResult(next);
      setEditedContent(next.content);
      setVariant(next.variant);
    } catch (caught) {
      setError(
        caught instanceof Error
          ? caught.message
          : "Could not generate marketing copy right now. No message was sent.",
      );
      setFailedPayload(payload);
    } finally {
      setGenerating(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const payload = buildPayload(0);
    if (!payload) return;
    void runGeneration(payload);
  }

  function handleRegenerate() {
    if (generating) return;
    const payload = buildPayload(variant + 1);
    if (!payload) return;
    void runGeneration(payload);
  }

  async function handleCopy() {
    if (!editedContent.trim()) return;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(editedContent);
      } else {
        throw new Error("Clipboard unavailable");
      }
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }

  function handleDownload() {
    if (!editedContent.trim()) return;
    const blob = new Blob([editedContent], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const safeName =
      `${businessName}-${outputType}-${language}`
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60) || "marketing-copy";
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${safeName}.txt`;
    document.body.appendChild(anchor);
    anchor.click();
    anchor.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-5">
      <Alert
        variant={aiStatus.configured ? "info" : "warning"}
        title={`AI engine: ${aiStatus.label}`}
        className="bg-white/80"
      >
        <p>{aiStatus.detail}</p>
        {!aiStatus.configured ? (
          <p className="mt-1 text-xs">
            Local mode is active. Marketing copy is assembled from real workspace product records and
            deterministic templates. Add a server-side OPENAI_API_KEY for optional model-written variations.
          </p>
        ) : null}
      </Alert>

      <Alert variant="info" title="Nothing is sent automatically">
        <p>
          Marketing copy is always a draft. Review and edit it, then copy or download it and share it
          manually on your chosen channel. BizPilot never sends messages for you.
        </p>
      </Alert>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
        <Card>
          <CardHeader>
            <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
              AI Marketing Assistant
            </div>
            <CardTitle className="mt-1 text-lg">Campaign brief</CardTitle>
            <CardDescription>
              Choose the format, audience, language, tone, and platform. Product details are read from your
              workspace records.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <Field
                label="Product"
                htmlFor="marketing-product"
                optional
                hint={
                  products.length === 0
                    ? "No active products are visible to your role, so copy will be business-wide."
                    : "Leave as business-wide or pick a real product for accurate name, description, and price."
                }
              >
                <Select
                  id="marketing-product"
                  value={productId}
                  onChange={(event) => setProductId(event.target.value)}
                  disabled={generating}
                >
                  <option value="">Business-wide (no specific product)</option>
                  {products.map((product) => (
                    <option key={product.id} value={product.id}>
                      {product.name}
                      {product.sku ? ` · ${product.sku}` : ""}
                    </option>
                  ))}
                </Select>
              </Field>

              {selectedProduct ? (
                <div className="rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
                  <p className="font-semibold text-navy-900">{selectedProduct.name}</p>
                  <p className="mt-0.5">
                    {formatAmount(selectedProduct.sellingPrice, currency)} per {selectedProduct.unit}
                    {selectedProduct.description ? ` · ${selectedProduct.description}` : ""}
                  </p>
                </div>
              ) : null}

              <Field
                label="Target audience"
                htmlFor="marketing-audience"
                error={audienceError ?? undefined}
                hint="Who should this speak to? For example: salons in Kigali, existing wholesale customers, new parents."
              >
                <Input
                  id="marketing-audience"
                  value={targetAudience}
                  onChange={(event) => {
                    setTargetAudience(event.target.value);
                    if (audienceError) setAudienceError(null);
                  }}
                  placeholder="e.g. local retail customers"
                  maxLength={160}
                  disabled={generating}
                  required
                />
              </Field>

              <div className="grid gap-4 sm:grid-cols-2">
                <Field label="Output format" htmlFor="marketing-output-type">
                  <Select
                    id="marketing-output-type"
                    value={outputType}
                    onChange={(event) => setOutputType(event.target.value as MarketingOutputType)}
                    disabled={generating}
                  >
                    {MARKETING_OUTPUT_TYPES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Objective" htmlFor="marketing-objective">
                  <Select
                    id="marketing-objective"
                    value={objective}
                    onChange={(event) => setObjective(event.target.value as MarketingObjective)}
                    disabled={generating}
                  >
                    {MARKETING_OBJECTIVES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Language" htmlFor="marketing-language">
                  <Select
                    id="marketing-language"
                    value={language}
                    onChange={(event) => setLanguage(event.target.value as AiLanguage)}
                    disabled={generating}
                  >
                    {AI_LANGUAGES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Tone" htmlFor="marketing-tone">
                  <Select
                    id="marketing-tone"
                    value={tone}
                    onChange={(event) => setTone(event.target.value as MarketingTone)}
                    disabled={generating}
                  >
                    {MARKETING_TONES.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Platform" htmlFor="marketing-platform" className="sm:col-span-2">
                  <Select
                    id="marketing-platform"
                    value={platform}
                    onChange={(event) => setPlatform(event.target.value as MarketingPlatform)}
                    disabled={generating}
                  >
                    {MARKETING_PLATFORMS.map((item) => (
                      <option key={item.value} value={item.value}>
                        {item.label}
                      </option>
                    ))}
                  </Select>
                </Field>
              </div>

              <Field
                label="Additional details"
                htmlFor="marketing-details"
                optional
                hint="Offer terms, dates, pickup or delivery info. Only facts you provide here or in the product record are used."
              >
                <Textarea
                  id="marketing-details"
                  value={additionalDetails}
                  onChange={(event) => setAdditionalDetails(event.target.value)}
                  placeholder="e.g. Free delivery within Kigali until Friday; order by WhatsApp."
                  rows={3}
                  maxLength={600}
                  disabled={generating}
                />
              </Field>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Button type="submit" disabled={generating}>
                  {generating ? (
                    <Spinner className="h-4 w-4 text-white" label="Generating marketing copy" />
                  ) : (
                    <Sparkles aria-hidden="true" className="h-4 w-4" />
                  )}
                  {generating ? "Generating…" : "Generate copy"}
                </Button>
                <p className="text-xs text-slate-500">Creates an editable draft only — nothing is sent.</p>
              </div>
            </form>
          </CardContent>
        </Card>

        <Card className="flex flex-col" aria-busy={generating}>
          <CardHeader>
            <CardTitle className="text-lg">Generated copy</CardTitle>
            <CardDescription>
              Edit freely, then copy or download. {businessName} · {currency}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-1 flex-col gap-4">
            {error ? (
              <Alert variant="error" title="Generation failed">
                <p>{error}</p>
                <p className="mt-1 text-xs">No message was sent.</p>
                {failedPayload ? (
                  <Button
                    size="sm"
                    variant="outline"
                    className="mt-2"
                    onClick={() => void runGeneration(failedPayload)}
                    disabled={generating}
                  >
                    <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                    Retry
                  </Button>
                ) : null}
              </Alert>
            ) : null}

            {generating && !result ? (
              <div className="space-y-3" aria-label="Generating marketing copy">
                <div className="flex items-center gap-2 text-sm font-medium text-slate-600">
                  <Spinner className="h-4 w-4 text-brand-600" />
                  Drafting copy for your selected channel…
                </div>
                <Skeleton className="h-6 w-1/2" />
                <Skeleton className="h-48 w-full rounded-2xl" />
                <Skeleton className="h-10 w-2/3" />
              </div>
            ) : null}

            {!generating && !result && !error ? (
              <div className="flex flex-1 flex-col items-center justify-center gap-4">
                <EmptyState
                  icon={<Megaphone aria-hidden="true" className="h-5 w-5" />}
                  title="Your marketing draft will appear here"
                  description="Pick a format on the left and generate copy in English, Kinyarwanda, French, or Kiswahili. You can edit the result before sharing it."
                  className="w-full bg-white/80"
                />
                <div className="flex flex-wrap justify-center gap-1.5">
                  {MARKETING_OUTPUT_TYPES.map((item) => (
                    <span
                      key={item.value}
                      className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-[11px] font-medium text-slate-600"
                    >
                      {item.label}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}

            {result ? (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  <span className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 font-medium text-brand-700">
                    <Sparkles aria-hidden="true" className="h-3 w-3" />
                    {result.providerLabel}
                  </span>
                  {result.product ? (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                      Product: {result.product.name}
                    </span>
                  ) : (
                    <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
                      Business-wide
                    </span>
                  )}
                  <span className="rounded-full bg-slate-100 px-2.5 py-1 font-medium uppercase text-slate-600">
                    {language}
                  </span>
                  {generating ? (
                    <span className="inline-flex items-center gap-1 text-slate-500">
                      <Spinner className="h-3.5 w-3.5 text-brand-600" />
                      Regenerating…
                    </span>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <label htmlFor="marketing-result" className="text-sm font-medium text-navy-900">
                    Editable copy
                  </label>
                  <Textarea
                    id="marketing-result"
                    value={editedContent}
                    onChange={(event) => {
                      setEditedContent(event.target.value);
                      setCopyState("idle");
                    }}
                    rows={13}
                    disabled={generating}
                    className={cn("min-h-[18rem] resize-y leading-relaxed", generating && "opacity-70")}
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                    <span>
                      {editedContent.length} characters · {wordCount} words
                    </span>
                    <span>Draft only · not sent</span>
                  </div>
                </div>

                {copyState === "failed" ? (
                  <Alert variant="warning" className="py-2 text-xs">
                    Automatic copy failed in this browser. Select the text above and copy it manually, or
                    download the .txt file.
                  </Alert>
                ) : null}

                <div className="flex flex-wrap gap-2">
                  <Button size="sm" onClick={() => void handleCopy()} disabled={!editedContent.trim() || generating}>
                    {copyState === "copied" ? (
                      <Check aria-hidden="true" className="h-4 w-4" />
                    ) : (
                      <Copy aria-hidden="true" className="h-4 w-4" />
                    )}
                    {copyState === "copied" ? "Copied" : "Copy text"}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleDownload}
                    disabled={!editedContent.trim() || generating}
                  >
                    <Download aria-hidden="true" className="h-4 w-4" />
                    Download .txt
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={handleRegenerate}
                    disabled={generating}
                  >
                    {generating ? (
                      <Spinner className="h-3.5 w-3.5" label="Regenerating" />
                    ) : (
                      <RefreshCw aria-hidden="true" className="h-3.5 w-3.5" />
                    )}
                    Regenerate
                  </Button>
                </div>
              </div>
            ) : null}

            {result ? (
              <div className="mt-auto rounded-xl border border-slate-200 bg-slate-50/80 px-3 py-2.5 text-xs leading-relaxed text-slate-600">
                <p className="flex items-center gap-1.5 font-semibold text-navy-900">
                  <Send aria-hidden="true" className="h-3.5 w-3.5 text-slate-500" />
                  Manual sharing only
                </p>
                <p className="mt-0.5">
                  BizPilot does not connect to WhatsApp, social networks, SMS, or email for sending. Copy or
                  download this draft and share it yourself.
                </p>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
