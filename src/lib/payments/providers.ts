import "server-only";

/**
 * Payment provider integration boundary.
 *
 * Stage 3 records payments that were received outside the app (cash, mobile
 * money, bank transfer, card, other). Live provider collection APIs and
 * webhooks are intentionally NOT implemented yet: every provider below reports
 * its configuration status honestly and refuses to pretend a charge succeeded.
 *
 * To enable a provider later, implement its adapter methods using server-side
 * credentials, add a signed webhook route that verifies the provider signature,
 * and only mark a payment as received after the provider confirms it.
 */

export type PaymentProviderId = "mtn_momo" | "airtel_money";

export type PaymentProviderStatus = {
  id: PaymentProviderId;
  label: string;
  configured: boolean;
  requiredEnv: string[];
  message: string;
};

export type CollectionRequest = {
  businessId: string;
  invoiceId: string;
  amount: number;
  currency: string;
  phoneNumber: string;
  reference: string;
};

export type CollectionResponse = {
  providerReference: string;
  status: "pending" | "completed" | "failed";
};

export type WebhookVerification = {
  valid: boolean;
  providerReference?: string;
  status?: "pending" | "completed" | "failed";
};

export class PaymentProviderNotConfiguredError extends Error {
  readonly providerId: PaymentProviderId;
  readonly code = "provider_not_configured";

  constructor(providerId: PaymentProviderId, message: string) {
    super(message);
    this.name = "PaymentProviderNotConfiguredError";
    this.providerId = providerId;
  }
}

export interface PaymentProviderAdapter {
  readonly id: PaymentProviderId;
  readonly label: string;
  readonly requiredEnv: string[];
  isConfigured(): boolean;
  /** Initiates a collection request. Throws when the provider is not configured. */
  initiateCollection(input: CollectionRequest): Promise<CollectionResponse>;
  /** Verifies and parses a callback. Throws when the provider is not configured. */
  verifyWebhook(payload: string, signature: string | null): Promise<WebhookVerification>;
}

function readEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : null;
}

const PROVIDER_DEFINITIONS: Array<{
  id: PaymentProviderId;
  label: string;
  requiredEnv: string[];
}> = [
  {
    id: "mtn_momo",
    label: "MTN Mobile Money",
    requiredEnv: [
      "MTN_MOMO_BASE_URL",
      "MTN_MOMO_SUBSCRIPTION_KEY",
      "MTN_MOMO_API_USER",
      "MTN_MOMO_API_KEY",
    ],
  },
  {
    id: "airtel_money",
    label: "Airtel Money",
    requiredEnv: [
      "AIRTEL_MONEY_BASE_URL",
      "AIRTEL_MONEY_CLIENT_ID",
      "AIRTEL_MONEY_CLIENT_SECRET",
    ],
  },
];

export function getPaymentProviderStatuses(): PaymentProviderStatus[] {
  return PROVIDER_DEFINITIONS.map((definition) => {
    const missing = definition.requiredEnv.filter((name) => !readEnv(name));
    const configured = missing.length === 0;
    return {
      id: definition.id,
      label: definition.label,
      configured,
      requiredEnv: definition.requiredEnv,
      message: configured
        ? "Credentials detected, but live collection and webhook handling are not implemented in this build. Record received payments manually."
        : `Not configured. Missing: ${missing.join(", ")}. Record received mobile-money payments manually instead.`,
    };
  });
}

function createUnconfiguredAdapter(definition: (typeof PROVIDER_DEFINITIONS)[number]): PaymentProviderAdapter {
  const isConfigured = () => definition.requiredEnv.every((name) => Boolean(readEnv(name)));
  const unavailableMessage = () =>
    `${definition.label} integration is not available in this build. Payments must be recorded manually after they are received.`;

  return {
    id: definition.id,
    label: definition.label,
    requiredEnv: definition.requiredEnv,
    isConfigured,
    async initiateCollection() {
      throw new PaymentProviderNotConfiguredError(definition.id, unavailableMessage());
    },
    async verifyWebhook() {
      throw new PaymentProviderNotConfiguredError(definition.id, unavailableMessage());
    },
  };
}

export function getPaymentProviderAdapter(id: PaymentProviderId): PaymentProviderAdapter {
  const definition = PROVIDER_DEFINITIONS.find((item) => item.id === id);
  if (!definition) {
    throw new PaymentProviderNotConfiguredError("mtn_momo", "Unknown payment provider.");
  }
  return createUnconfiguredAdapter(definition);
}

export function listPaymentProviderAdapters(): PaymentProviderAdapter[] {
  return PROVIDER_DEFINITIONS.map(createUnconfiguredAdapter);
}
