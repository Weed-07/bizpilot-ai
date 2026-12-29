import "server-only";

/**
 * Subscription billing provider boundary.
 *
 * Stage 5 ships integration-ready adapter stubs for local payment providers
 * (Mobile Money). No live charge is ever simulated: when credentials are
 * absent (or even when present, until a real integration and signed webhook
 * are implemented), the adapter throws and the caller records an honest
 * local/dev subscription state change ("no charge collected").
 *
 * To enable a provider later:
 *   1. Implement initiateSubscriptionCharge with server-side credentials.
 *   2. Add a signed webhook route that verifies the provider signature.
 *   3. Only mark billing_records.status = 'paid_external' after verification.
 */

export type BillingProviderId = "mtn_momo" | "airtel_money";

export type BillingProviderStatus = {
  id: BillingProviderId;
  label: string;
  configured: boolean;
  requiredEnv: string[];
  liveImplemented: false;
  message: string;
};

export type SubscriptionChargeRequest = {
  businessId: string;
  subscriptionId: string;
  planCode: string;
  amount: number;
  currency: string;
  billingCycle: "monthly" | "yearly";
  phoneNumber: string;
  reference: string;
};

export type SubscriptionChargeResponse = {
  providerReference: string;
  status: "pending" | "completed" | "failed";
};

export class BillingProviderNotConfiguredError extends Error {
  readonly providerId: BillingProviderId;
  readonly code = "billing_provider_not_configured";

  constructor(providerId: BillingProviderId, message: string) {
    super(message);
    this.name = "BillingProviderNotConfiguredError";
    this.providerId = providerId;
  }
}

export interface BillingProviderAdapter {
  readonly id: BillingProviderId;
  readonly label: string;
  readonly requiredEnv: string[];
  isConfigured(): boolean;
  /** Initiates a subscription charge. Throws until a live integration exists. */
  initiateSubscriptionCharge(input: SubscriptionChargeRequest): Promise<SubscriptionChargeResponse>;
}

function readEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : null;
}

const PROVIDER_DEFINITIONS: Array<{
  id: BillingProviderId;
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

export const LOCAL_DEV_BILLING_LABEL =
  "Local/dev state change — no payment was collected. Configure a billing provider to collect live charges.";

export function getBillingProviderStatuses(): BillingProviderStatus[] {
  return PROVIDER_DEFINITIONS.map((definition) => {
    const missing = definition.requiredEnv.filter((name) => !readEnv(name));
    const configured = missing.length === 0;
    return {
      id: definition.id,
      label: definition.label,
      configured,
      requiredEnv: definition.requiredEnv,
      liveImplemented: false,
      message: configured
        ? "Credentials detected, but live subscription billing is not implemented in this build. Plan changes stay in local/dev state until a live integration and signed webhook are added."
        : `Not configured. Missing: ${missing.join(", ")}. Plan changes stay in local/dev state without collecting payment.`,
    };
  });
}

function createStubAdapter(
  definition: (typeof PROVIDER_DEFINITIONS)[number],
): BillingProviderAdapter {
  const isConfigured = () => definition.requiredEnv.every((name) => Boolean(readEnv(name)));
  const unavailableMessage = () =>
    `${definition.label} subscription billing is not available in this build. No charge was initiated.`;

  return {
    id: definition.id,
    label: definition.label,
    requiredEnv: definition.requiredEnv,
    isConfigured,
    async initiateSubscriptionCharge() {
      throw new BillingProviderNotConfiguredError(definition.id, unavailableMessage());
    },
  };
}

export function getBillingProviderAdapter(id: BillingProviderId): BillingProviderAdapter {
  const definition = PROVIDER_DEFINITIONS.find((item) => item.id === id);
  if (!definition) {
    throw new BillingProviderNotConfiguredError("mtn_momo", "Unknown billing provider.");
  }
  return createStubAdapter(definition);
}

export function listBillingProviderAdapters(): BillingProviderAdapter[] {
  return PROVIDER_DEFINITIONS.map(createStubAdapter);
}
