import "server-only";
import type { AiPublicStatus } from "./options";

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-4o-mini";
const DEFAULT_TIMEOUT_MS = 30_000;

export type AiServerConfig = {
  configured: boolean;
  apiKey?: string;
  baseUrl: string;
  model: string;
};

export class AiProviderError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "AiProviderError";
    this.code = code;
  }
}

function readEnv(name: string): string | undefined {
  const raw = process.env[name];
  if (typeof raw !== "string") return undefined;
  const trimmed = raw.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

function resolveBaseUrl(): string {
  const configured = readEnv("OPENAI_BASE_URL");
  if (!configured) return DEFAULT_BASE_URL;
  try {
    const parsed = new URL(configured);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      throw new Error("bad protocol");
    }
    return parsed.toString().replace(/\/+$/, "");
  } catch {
    return DEFAULT_BASE_URL;
  }
}

/**
 * Server-only OpenAI-compatible configuration.
 * The API key is read only here and is never returned to client components.
 */
export function getAiServerConfig(): AiServerConfig {
  const apiKey = readEnv("OPENAI_API_KEY");
  const model = readEnv("OPENAI_MODEL") ?? DEFAULT_MODEL;
  const baseUrl = resolveBaseUrl();
  return {
    configured: Boolean(apiKey),
    apiKey,
    baseUrl,
    model,
  };
}

export function getAiPublicStatus(): AiPublicStatus {
  const config = getAiServerConfig();
  if (config.configured) {
    return {
      mode: "llm",
      configured: true,
      model: config.model,
      label: `OpenAI-compatible (${config.model})`,
      detail:
        "An external LLM is configured server-side. Business answers are still computed from real tenant-scoped database data first.",
    };
  }
  return {
    mode: "local",
    configured: false,
    label: "Local deterministic engine",
    detail:
      "No external LLM key is configured. The local intent router and database analytics engine answer supported questions using real PostgreSQL data.",
  };
}

export type AiChatMessage = {
  role: "system" | "user" | "assistant";
  content: string;
};

export async function createAiChatCompletion(input: {
  messages: AiChatMessage[];
  temperature?: number;
  maxTokens?: number;
}): Promise<{ content: string; model: string }> {
  const config = getAiServerConfig();
  if (!config.configured || !config.apiKey) {
    throw new AiProviderError("not_configured", "External AI provider is not configured.");
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), DEFAULT_TIMEOUT_MS);
  try {
    const response = await fetch(`${config.baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${config.apiKey}`,
      },
      body: JSON.stringify({
        model: config.model,
        messages: input.messages,
        temperature: input.temperature ?? 0.2,
        max_tokens: input.maxTokens ?? 900,
      }),
      signal: controller.signal,
      cache: "no-store",
    });

    if (!response.ok) {
      console.error("[bizpilot:ai] provider returned an error", {
        status: response.status,
        model: config.model,
      });
      throw new AiProviderError("provider_failed", "The external AI provider request failed.");
    }

    const payload = (await response.json().catch(() => null)) as
      | { choices?: Array<{ message?: { content?: unknown } }>; model?: unknown }
      | null;
    const rawContent = payload?.choices?.[0]?.message?.content;
    const content = typeof rawContent === "string" ? rawContent.trim() : "";
    if (!content) {
      throw new AiProviderError("empty_response", "The external AI provider returned an empty response.");
    }
    const model = typeof payload?.model === "string" && payload.model.trim() ? payload.model : config.model;
    return { content, model };
  } catch (error) {
    if (error instanceof AiProviderError) throw error;
    console.error("[bizpilot:ai] provider request failed", {
      name: error instanceof Error ? error.name : "unknown",
    });
    throw new AiProviderError("provider_unavailable", "The external AI provider is unavailable.");
  } finally {
    clearTimeout(timeout);
  }
}
