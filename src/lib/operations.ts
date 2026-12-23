export const PAYMENT_METHODS = [
  { value: "cash", label: "Cash" },
  { value: "mobile_money", label: "Mobile Money" },
  { value: "bank_transfer", label: "Bank Transfer" },
  { value: "card", label: "Card" },
  { value: "other", label: "Other" },
] as const;

export type PaymentMethodValue = (typeof PAYMENT_METHODS)[number]["value"];
export const PAYMENT_METHOD_VALUES = PAYMENT_METHODS.map((method) => method.value) as [
  PaymentMethodValue,
  ...PaymentMethodValue[],
];

export function paymentMethodLabel(value: string | null | undefined): string {
  if (!value) return "—";
  return PAYMENT_METHODS.find((method) => method.value === value)?.label ?? value;
}

export const CUSTOMER_INTERACTION_TYPES = [
  { value: "note", label: "Note" },
  { value: "call", label: "Phone call" },
  { value: "email", label: "Email" },
  { value: "meeting", label: "Meeting" },
  { value: "follow_up", label: "Follow-up" },
  { value: "other", label: "Other" },
] as const;

export const INTERACTION_TYPE_VALUES = CUSTOMER_INTERACTION_TYPES.map((item) => item.value) as [
  string,
  ...string[],
];

export const SALE_STATUS_LABELS: Record<string, string> = {
  draft: "Draft",
  completed: "Completed",
  cancelled: "Voided",
  refunded: "Refunded",
};

export const INVENTORY_MOVEMENT_LABELS: Record<string, string> = {
  opening_balance: "Opening balance",
  purchase: "Stock purchase",
  sale: "Sale",
  return: "Return",
  adjustment: "Adjustment",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
};

export const CUSTOMER_SEGMENTS = [
  { value: "all", label: "All customers" },
  { value: "new", label: "New (no purchases)" },
  { value: "active", label: "Active (last 30 days)" },
  { value: "at_risk", label: "At risk (31–90 days)" },
  { value: "dormant", label: "Dormant (90+ days)" },
  { value: "vip", label: "VIP (repeat high spenders)" },
] as const;

export type CustomerSegment = (typeof CUSTOMER_SEGMENTS)[number]["value"];
