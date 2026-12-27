import type { AiLanguage, AiProviderMode } from "./options";

export type AiMessageRole = "system" | "user" | "assistant" | "tool";

export type AiPendingAction = {
  id: string;
  type: "create_task";
  title: string;
  description?: string;
  summary: string;
};

export type AiActionResult = {
  actionId: string;
  status: "confirmed" | "cancelled";
  message?: string;
  entityId?: string;
};

export type AiMessageMetadata = {
  provider?: AiProviderMode | "local-fallback";
  providerLabel?: string;
  model?: string;
  language?: AiLanguage;
  intent?: string;
  grounded?: boolean;
  pendingAction?: AiPendingAction;
  actionResult?: AiActionResult;
  note?: string;
};

export type AiConversationSummary = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

export type AiStoredMessage = {
  id: string;
  role: AiMessageRole;
  content: string;
  metadata: AiMessageMetadata;
  createdAt: string;
};

export type AiConversationDetail = {
  conversation: AiConversationSummary;
  messages: AiStoredMessage[];
};

export type AiProductOption = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  sellingPrice: number;
  description: string | null;
};
