export const AI_LANGUAGES = [
  { value: "en", label: "English" },
  { value: "rw", label: "Kinyarwanda" },
  { value: "fr", label: "Français" },
  { value: "sw", label: "Kiswahili" },
] as const;

export type AiLanguage = (typeof AI_LANGUAGES)[number]["value"];

export const AI_LANGUAGE_VALUES = AI_LANGUAGES.map((item) => item.value) as [
  AiLanguage,
  ...AiLanguage[],
];

export function normalizeAiLanguage(
  value: string | null | undefined,
  fallback: AiLanguage = "en",
): AiLanguage {
  const normalized = (value ?? "").trim().toLowerCase();
  if (!normalized) return fallback;
  const prefix = normalized.split(/[-_]/)[0];
  if (prefix === "en" || prefix === "rw" || prefix === "fr" || prefix === "sw") {
    return prefix;
  }
  return fallback;
}

export function aiLanguageLabel(language: AiLanguage): string {
  return AI_LANGUAGES.find((item) => item.value === language)?.label ?? "English";
}

/** Picks the business's preferred language, then the user's locale, then English. */
export function resolveDefaultAiLanguage(
  businessLanguage: string | null | undefined,
  userLocale?: string | null,
): AiLanguage {
  const userFallback = normalizeAiLanguage(userLocale, "en");
  return normalizeAiLanguage(businessLanguage, userFallback);
}

export const ASSISTANT_STARTERS: Record<AiLanguage, string[]> = {
  en: [
    "How are my sales today?",
    "Show sales this week and this month",
    "Give me a monthly revenue and profit summary",
    "What are my fastest-selling products?",
    "Which products need restocking?",
    "Show outstanding and overdue invoices",
    "How much did I spend on Transportation this month?",
    "Who are my most frequent customers?",
    "Write a promotional message for my business",
  ],
  rw: [
    "Amafaranga yinjiye uyu munsi ni angahe?",
    "Nerekana amafaranga yinjiye iki cyumweru n'uku kwezi",
    "Nsobora amafaranga yinjiye n'inyungu z'uku kwezi",
    "Ni ibihe bicuruzwa bigurwa cyane?",
    "Ni ibihe bicuruzwa bikwiye kongerwa mu bubiko?",
    "Nerekana fagitire zitaswirwa n'izarenze igihe",
    "Nakoresheje angahe muri Transportation uku kwezi?",
    "Ni abakiriya bakoresha cyane?",
    "Andikira ubucuruzi bwanjye ubutumwa bwamamaza",
  ],
  fr: [
    "Quel est mon chiffre d'affaires aujourd'hui ?",
    "Affiche les ventes de cette semaine et de ce mois",
    "Donne-moi un résumé mensuel du chiffre d'affaires et du bénéfice",
    "Quels sont mes produits les plus vendus ?",
    "Quels produits faut-il réapprovisionner ?",
    "Affiche les factures impayées et en retard",
    "Combien ai-je dépensé en Transport ce mois ?",
    "Qui sont mes clients les plus fréquents ?",
    "Écris un message promotionnel pour mon entreprise",
  ],
  sw: [
    "Mauzo yangu yalikuwa vipi leo?",
    "Onyesha mauzo ya wiki hii na mwezi huu",
    "Nipe muhtasari wa mapato na faida ya mwezi",
    "Ni bidhaa gani zinazouzwa zaidi?",
    "Ni bidhaa gani zinazohitaji kuongezwa kwenye stoki?",
    "Onyesha ankara ambazo hazijalipwa na zilizochelewa",
    "Nilitumia kiasi gani kwa Usafiri mwezi huu?",
    "Ni wateja gani wanaonunua mara nyingi zaidi?",
    "Andika ujumbe wa matangazo kwa biashara yangu",
  ],
};

export const MARKETING_OUTPUT_TYPES = [
  { value: "social_caption", label: "Social media caption" },
  { value: "product_description", label: "Product description" },
  { value: "promotional_announcement", label: "Promotional announcement" },
  { value: "whatsapp_message", label: "WhatsApp marketing message" },
  { value: "special_offer", label: "Special offer" },
  { value: "product_launch", label: "Product launch announcement" },
  { value: "customer_followup", label: "Customer follow-up message" },
] as const;

export type MarketingOutputType = (typeof MARKETING_OUTPUT_TYPES)[number]["value"];
export const MARKETING_OUTPUT_TYPE_VALUES = MARKETING_OUTPUT_TYPES.map((item) => item.value) as [
  MarketingOutputType,
  ...MarketingOutputType[],
];

export const MARKETING_OBJECTIVES = [
  { value: "increase_sales", label: "Increase sales" },
  { value: "launch_product", label: "Launch a new product" },
  { value: "promote_offer", label: "Promote a special offer" },
  { value: "reengage_customers", label: "Re-engage existing customers" },
  { value: "build_awareness", label: "Build brand awareness" },
  { value: "drive_traffic", label: "Drive store visits or messages" },
] as const;

export type MarketingObjective = (typeof MARKETING_OBJECTIVES)[number]["value"];
export const MARKETING_OBJECTIVE_VALUES = MARKETING_OBJECTIVES.map((item) => item.value) as [
  MarketingObjective,
  ...MarketingObjective[],
];

export const MARKETING_TONES = [
  { value: "friendly", label: "Friendly" },
  { value: "professional", label: "Professional" },
  { value: "enthusiastic", label: "Enthusiastic" },
  { value: "urgent", label: "Urgent" },
  { value: "premium", label: "Premium" },
] as const;

export type MarketingTone = (typeof MARKETING_TONES)[number]["value"];
export const MARKETING_TONE_VALUES = MARKETING_TONES.map((item) => item.value) as [
  MarketingTone,
  ...MarketingTone[],
];

export const MARKETING_PLATFORMS = [
  { value: "general", label: "General / multiple channels" },
  { value: "facebook", label: "Facebook" },
  { value: "instagram", label: "Instagram" },
  { value: "whatsapp", label: "WhatsApp" },
  { value: "tiktok", label: "TikTok" },
  { value: "x", label: "X (Twitter)" },
  { value: "linkedin", label: "LinkedIn" },
] as const;

export type MarketingPlatform = (typeof MARKETING_PLATFORMS)[number]["value"];
export const MARKETING_PLATFORM_VALUES = MARKETING_PLATFORMS.map((item) => item.value) as [
  MarketingPlatform,
  ...MarketingPlatform[],
];

export type AiProviderMode = "llm" | "local";

export type AiPublicStatus = {
  mode: AiProviderMode;
  configured: boolean;
  model?: string;
  label: string;
  detail: string;
};
