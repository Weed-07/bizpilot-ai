export const PLAN_FEATURE_LABELS: Record<string, string> = {
  basic_sales: "Basic sales",
  basic_inventory: "Basic inventory",
  customers: "Customers",
  basic_reporting: "Basic reporting",
  limited_ai: "Limited AI usage",
  advanced_analytics: "Advanced analytics",
  ai_assistant: "AI business assistant",
  invoices: "Invoices",
  expenses: "Expenses",
  advanced_inventory_reports: "Advanced inventory reports",
  advanced_ai: "Advanced AI features",
  multiple_staff_accounts: "Multiple staff accounts",
  advanced_reporting: "Advanced reporting",
  priority_support: "Priority support",
  automation: "Additional automation",
};

export const PLAN_FEATURE_ORDER = [
  "basic_sales",
  "basic_inventory",
  "customers",
  "basic_reporting",
  "limited_ai",
  "advanced_analytics",
  "ai_assistant",
  "invoices",
  "expenses",
  "advanced_inventory_reports",
  "advanced_ai",
  "multiple_staff_accounts",
  "advanced_reporting",
  "priority_support",
  "automation",
] as const;

export const PLAN_LIMIT_LABELS: Record<string, string> = {
  max_users: "Maximum seats (including owner)",
  max_products: "Products",
  max_ai_messages_per_month: "AI messages per month",
};

export function featureLabel(key: string): string {
  return PLAN_FEATURE_LABELS[key] ?? key;
}

export function limitLabel(key: string): string {
  return PLAN_LIMIT_LABELS[key] ?? key;
}

export const SUBSCRIPTION_STATUS_LABELS: Record<string, string> = {
  trialing: "Trial",
  active: "Active",
  pending_payment: "Pending payment",
  past_due: "Past due",
  canceled: "Canceled",
  expired: "Expired",
};

export function subscriptionStatusLabel(status: string): string {
  return SUBSCRIPTION_STATUS_LABELS[status] ?? status;
}

export const BILLING_RECORD_STATUS_LABELS: Record<string, string> = {
  local_dev_recorded: "Local/dev recorded — no charge",
  pending_payment: "Pending payment — no charge",
  paid_external: "Paid (external provider)",
  failed: "Failed",
  refunded: "Refunded",
  canceled: "Canceled",
  local_dev: "Local/dev state change",
};

export function billingRecordStatusLabel(status: string): string {
  return BILLING_RECORD_STATUS_LABELS[status] ?? status;
}
