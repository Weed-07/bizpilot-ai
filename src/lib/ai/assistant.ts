import "server-only";
import { randomUUID } from "node:crypto";
import type { BusinessAccess } from "@/lib/auth/guards";
import { formatAmount, formatQuantity } from "@/lib/utils";
import { createAiChatCompletion, getAiServerConfig } from "./config";
import { extractNumberBlobs, numbersAreGrounded } from "./grounding";
import { translate, type PhraseKey } from "./i18n";
import { generateMarketingCopy } from "./marketing";
import {
  ASSISTANT_STARTERS,
  aiLanguageLabel,
  resolveDefaultAiLanguage,
  type AiLanguage,
  type MarketingObjective,
  type MarketingOutputType,
  type MarketingPlatform,
  type MarketingTone,
} from "./options";
import {
  AiToolError,
  getExpenseBreakdown,
  getFrequentCustomers,
  getInvoiceBalances,
  getProductPerformance,
  getProfitSummary,
  getRestockSuggestions,
  getSalesSummary,
  listActiveProducts,
  type AiPeriodKey,
  type AiToolResource,
} from "./tools";
import type { AiMessageMetadata, AiPendingAction } from "./types";

export type AssistantAnswer = {
  content: string;
  metadata: AiMessageMetadata;
  intent: string;
  provider: "llm" | "local" | "local-fallback";
  providerLabel: string;
};

type FormatResult = {
  draft: string;
  grounded: boolean;
  resource?: AiToolResource;
  intent: string;
};

const PERIOD_TITLE_KEYS: Partial<Record<AiPeriodKey, PhraseKey>> = {
  today: "salesTitleToday",
  week: "salesTitleWeek",
  month: "salesTitleMonth",
};

const PERIOD_PHRASE_KEYS: Record<AiPeriodKey, PhraseKey> = {
  today: "periodToday",
  week: "periodWeek",
  month: "periodMonth",
  last7: "periodLast7",
  last30: "periodLast30",
};

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function detectPeriods(lower: string): AiPeriodKey[] {
  const periods: AiPeriodKey[] = [];
  if (/\b(today|aujourd'?hui|uyu munsi|leo)\b/.test(lower)) periods.push("today");
  if (/\b(week|weekly|semaine|cette semaine|cyumweru|iki cyumweru|wiki hii)\b/.test(lower)) {
    periods.push("week");
  }
  if (/\b(month|monthly|mois|ce mois|mensuel|kwezi|uku kwezi|mwezi huu)\b/.test(lower)) {
    periods.push("month");
  }
  if (/\b(last 7|7 days|7 jours|iminsi 7|siku 7)\b/.test(lower)) periods.push("last7");
  if (/\b(last 30|30 days|30 jours|iminsi 30|siku 30)\b/.test(lower)) periods.push("last30");
  return Array.from(new Set(periods));
}

function detectCategoryHint(message: string, lower: string): string | undefined {
  const match = message.match(
    /(?:on|for|in|sur|pour|dans|kwa|muri|kuri)\s+([A-Za-zÀ-ÿ0-9'’-]+(?:\s+[A-Za-zÀ-ÿ0-9'’-]+){0,4})/i,
  );
  if (!match?.[1]) return undefined;
  let hint = match[1].trim();
  hint = hint.replace(
    /\s+(this month|this week|today|last month|last week|ce mois|ce mois-ci|cette semaine|aujourd'?hui|uku kwezi|iki cyumweru|uyu munsi|mwezi huu|wiki hii|leo)\b.*$/i,
    "",
  );
  hint = hint.replace(/[?!.,;:]+$/g, "").trim();
  if (hint.length < 2) return undefined;
  const normalizedHint = normalize(hint);
  if (normalizedHint === "the" || normalizedHint === "my" || normalizedHint === "our") return undefined;
  void lower;
  return hint;
}

function matchCategory<T extends { name: string }>(
  categories: T[],
  message: string,
  _lower: string,
  hint: string | undefined,
): T | undefined {
  const normalizedMessage = normalize(message);
  const direct = categories
    .filter((category) => {
      const name = normalize(category.name);
      return name.length >= 2 && normalizedMessage.includes(name);
    })
    .sort((a, b) => b.name.length - a.name.length);
  if (direct[0]) return direct[0];
  if (!hint) return undefined;
  const normalizedHint = normalize(hint);
  if (normalizedHint.length < 3) return undefined;
  return categories.find((category) => {
    const name = normalize(category.name);
    return name.includes(normalizedHint) || normalizedHint.includes(name);
  });
}

function resourceKey(resource: AiToolResource | undefined): PhraseKey {
  switch (resource) {
    case "sales":
      return "resourceSales";
    case "expenses":
      return "resourceExpenses";
    case "invoices":
      return "resourceInvoices";
    case "payments":
      return "resourcePayments";
    case "products":
      return "resourceProducts";
    case "inventory":
      return "resourceInventory";
    case "customers":
      return "resourceCustomers";
    default:
      return "resourceSales";
  }
}

function formatSales(
  language: AiLanguage,
  currency: string,
  summaries: Awaited<ReturnType<typeof getSalesSummary>>[],
): FormatResult {
  const blocks: string[] = [];
  for (const summary of summaries) {
    const titleKey = PERIOD_TITLE_KEYS[summary.period];
    const title = titleKey
      ? translate(language, titleKey)
      : `${translate(language, "metricRevenue")} — ${translate(language, PERIOD_PHRASE_KEYS[summary.period])}`;
    const lines = [
      `**${title}**`,
      translate(language, "salesRange", {
        start: summary.range.startDate,
        end: summary.range.endDate,
      }),
    ];
    if (summary.orders === 0) {
      lines.push("", translate(language, "noSalesInPeriod", { period: translate(language, PERIOD_PHRASE_KEYS[summary.period]) }));
    } else {
      lines.push(
        "",
        `- ${translate(language, "metricRevenue")}: ${formatAmount(summary.revenue, currency)}`,
        `- ${translate(language, "metricOrders")}: ${summary.orders}`,
        `- ${translate(language, "metricAverageOrder")}: ${formatAmount(summary.averageOrder, currency)}`,
      );
    }
    lines.push("", `_${translate(language, "salesBasisNote")}_`);
    blocks.push(lines.join("\n"));
  }
  return { draft: blocks.join("\n\n"), grounded: true, intent: "sales" };
}

function formatProfit(
  language: AiLanguage,
  currency: string,
  summary: Awaited<ReturnType<typeof getProfitSummary>>,
): FormatResult {
  const lines = [
    `**${translate(language, "profitTitleMonth", { month: summary.month })}**`,
    translate(language, "salesRange", { start: summary.startDate, end: summary.endDate }),
  ];
  if (summary.totalRevenue === 0 && summary.expenses === 0 && (summary.cogs ?? 0) === 0) {
    lines.push("", translate(language, "noFinancialData"));
    return { draft: lines.join("\n"), grounded: true, intent: "profit" };
  }
  lines.push(
    "",
    `- ${translate(language, "lineSalesRevenue")}: ${formatAmount(summary.salesRevenue, currency)}`,
    `- ${translate(language, "lineInvoicedRevenue")}: ${formatAmount(summary.invoicedRevenue, currency)}`,
    `- ${translate(language, "lineTotalRevenue")}: ${formatAmount(summary.totalRevenue, currency)}`,
    `- ${translate(language, "lineCogs")}: ${
      summary.cogs === null ? "—" : formatAmount(summary.cogs, currency)
    }`,
    `- ${translate(language, "lineGrossProfit")}: ${
      summary.grossProfit === null ? "—" : formatAmount(summary.grossProfit, currency)
    }`,
    `- ${translate(language, "lineExpenses")}: ${formatAmount(summary.expenses, currency)}`,
    `- ${translate(language, "lineNetProfit")}: ${
      summary.netProfit === null ? "—" : formatAmount(summary.netProfit, currency)
    }`,
  );
  if (summary.cogs === null) {
    lines.push("", `_${translate(language, "cogsUnavailable")}_`);
  }
  lines.push("", `_${translate(language, "profitNote")}_`);
  return { draft: lines.join("\n"), grounded: true, intent: "profit" };
}

function formatFastSellers(
  language: AiLanguage,
  currency: string,
  data: Awaited<ReturnType<typeof getProductPerformance>>,
): FormatResult {
  const lines = [`**${translate(language, "bestSellersTitle")}**`];
  if (data.fastMovers.length === 0) {
    lines.push("", translate(language, "noProductSales"));
  } else {
    lines.push("");
    data.fastMovers.forEach((item, index) => {
      const parts = [
        `${index + 1}. ${item.name}`,
        `${translate(language, "unitsSold")}: ${formatQuantity(item.unitsSold30d)}`,
        `${translate(language, "revenueLabel")}: ${formatAmount(item.revenue30d, currency)}`,
        `${translate(language, "onHand")}: ${formatQuantity(item.quantity)}`,
      ];
      if (item.daysOfCover !== null) {
        parts.push(`${translate(language, "daysCover")}: ${item.daysOfCover}`);
      }
      lines.push(parts.join(" · "));
    });
  }
  return { draft: lines.join("\n"), grounded: true, intent: "fast_sellers" };
}

function formatDeclining(
  language: AiLanguage,
  data: Awaited<ReturnType<typeof getProductPerformance>>,
): FormatResult {
  const lines = [`**${translate(language, "decliningTitle")}**`];
  if (data.decliningDemand.length === 0) {
    lines.push("", translate(language, "noDeclining"));
  } else {
    lines.push("");
    for (const item of data.decliningDemand) {
      lines.push(
        translate(language, "decliningLine", {
          name: item.name,
          current: formatQuantity(item.current30dUnits),
          previous: formatQuantity(item.previous30dUnits),
          pct: item.declinePct.toFixed(1),
          quantity: formatQuantity(item.quantity),
        }),
      );
    }
  }
  return { draft: lines.join("\n"), grounded: true, intent: "declining_demand" };
}

function restockReasonKey(reason: string): PhraseKey {
  if (reason.toLowerCase().startsWith("out of stock")) return "reasonOut";
  if (reason.toLowerCase().includes("minimum")) return "reasonLow";
  return "reasonCover";
}

function formatLowStock(
  language: AiLanguage,
  data: Awaited<ReturnType<typeof getRestockSuggestions>>,
): FormatResult {
  const lines = [`**${translate(language, "lowStockTitle")}**`];
  if (data.suggestions.length === 0) {
    lines.push("", translate(language, "noLowStock"));
  } else {
    lines.push("");
    for (const item of data.suggestions) {
      lines.push(
        `- ${translate(language, "lowStockLine", {
          name: item.name,
          quantity: formatQuantity(item.quantity),
          unit: item.unit,
          reorder: formatQuantity(item.reorderLevel),
          restock: formatQuantity(item.suggestedRestock),
          reason: translate(language, restockReasonKey(item.reason)),
        })}`,
      );
    }
  }
  lines.push("", `_${translate(language, "lowStockNote")}_`);
  return { draft: lines.join("\n"), grounded: true, intent: "low_stock" };
}

function formatInvoices(
  language: AiLanguage,
  currency: string,
  data: Awaited<ReturnType<typeof getInvoiceBalances>>,
  overdueOnly: boolean,
): FormatResult {
  if (data.invoices.length === 0) {
    return {
      draft: `**${translate(language, "outstandingTitle")}**\n\n${translate(language, "noOutstanding")}`,
      grounded: true,
      intent: overdueOnly ? "overdue_invoices" : "outstanding_invoices",
    };
  }
  const overdue = data.invoices.filter((invoice) => invoice.overdue);
  const lines = [
    `**${translate(language, overdueOnly ? "overdueTitle" : "outstandingTitle")}**`,
    "",
    translate(language, "totalOutstanding", {
      amount: formatAmount(data.totalOutstanding, currency),
      count: data.invoices.length,
    }),
    translate(language, "overdueSummary", {
      amount: formatAmount(data.overdueAmount, currency),
      count: data.overdueCount,
    }),
  ];
  const list = overdueOnly ? overdue : data.invoices;
  if (overdueOnly && list.length === 0) {
    lines.push("", translate(language, "noOverdue"));
  } else {
    lines.push("");
    list.forEach((invoice, index) => {
      const overdueSuffix = invoice.overdue
        ? translate(language, "overdueSuffix", { days: invoice.daysOverdue })
        : "";
      lines.push(
        `${index + 1}. ${translate(language, "invoiceLine", {
          invoice: invoice.invoiceNumber,
          customer: invoice.customerName,
          due: invoice.dueDate,
          balance: formatAmount(invoice.balance, currency),
          overdue: overdueSuffix,
        })}`,
      );
    });
  }
  return { draft: lines.join("\n"), grounded: true, intent: overdueOnly ? "overdue_invoices" : "outstanding_invoices" };
}

function formatExpenses(
  language: AiLanguage,
  currency: string,
  data: Awaited<ReturnType<typeof getExpenseBreakdown>>,
  hint: string | undefined,
  message: string,
): FormatResult {
  const periodLabel = translate(language, PERIOD_PHRASE_KEYS[data.period]);
  const lines = [
    `**${translate(language, "expensesTitle", { period: periodLabel })}**`,
    translate(language, "expenseRange", { start: data.range.startDate, end: data.range.endDate }),
  ];
  if (data.categories.length === 0) {
    lines.push("", translate(language, "noExpensesPeriod", { period: periodLabel }));
    return { draft: lines.join("\n"), grounded: true, intent: "expenses" };
  }
  lines.push(
    "",
    translate(language, "expensesTotal", {
      amount: formatAmount(data.total, currency),
      count: data.count,
    }),
  );
  const matched = matchCategory(data.categories, message, "", hint);
  if (hint && !matched) {
    lines.push(
      "",
      translate(language, "categoryNotFound", { hint }),
      "",
      ...data.categories.map((category) =>
        translate(language, "categoryLine", {
          name: category.name,
          amount: formatAmount(category.total, currency),
          count: category.count,
          share: `${category.share.toFixed(1)}%`,
        }),
      ),
    );
  } else if (matched) {
    lines.push(
      "",
      translate(language, "categoryMatched", {
        category: matched.name,
        amount: formatAmount(matched.total, currency),
        share: `${matched.share.toFixed(1)}%`,
      }),
    );
  } else {
    lines.push(
      "",
      ...data.categories.map((category) =>
        translate(language, "categoryLine", {
          name: category.name,
          amount: formatAmount(category.total, currency),
          count: category.count,
          share: `${category.share.toFixed(1)}%`,
        }),
      ),
    );
  }
  return { draft: lines.join("\n"), grounded: true, intent: "expenses" };
}

function formatCustomers(
  language: AiLanguage,
  currency: string,
  customers: Awaited<ReturnType<typeof getFrequentCustomers>>,
): FormatResult {
  const lines = [`**${translate(language, "frequentCustomersTitle")}**`];
  if (customers.length === 0) {
    lines.push("", translate(language, "noCustomers"));
  } else {
    lines.push("");
    customers.forEach((customer, index) => {
      const last = customer.lastPurchaseAt
        ? translate(language, "lastPurchaseSuffix", { date: customer.lastPurchaseAt.slice(0, 10) })
        : "";
      lines.push(
        translate(language, "customerLine", {
          rank: index + 1,
          name: customer.name,
          purchases: customer.purchases,
          amount: formatAmount(customer.totalSpent, currency),
          last,
        }),
      );
    });
  }
  return { draft: lines.join("\n"), grounded: true, intent: "frequent_customers" };
}

function detectMarketingOutputType(lower: string): MarketingOutputType {
  if (/\b(whatsapp)\b/.test(lower)) return "whatsapp_message";
  if (/\b(caption|instagram|tiktok|facebook|social)\b/.test(lower)) return "social_caption";
  if (/\b(launch|new product|nouveau produit|kuzindua|bidhaa mpya)\b/.test(lower)) return "product_launch";
  if (/\b(offer|discount|promo|promotion|offre| reduction|ofa|punguzo)\b/.test(lower)) return "special_offer";
  if (/\b(follow.?up|reengage|relance|suivi|ufuatiliaji)\b/.test(lower)) return "customer_followup";
  if (/\b(description|decrire|decris|maelezo)\b/.test(lower)) return "product_description";
  return "promotional_announcement";
}

function detectMarketingPlatform(lower: string): MarketingPlatform {
  if (/\bwhatsapp\b/.test(lower)) return "whatsapp";
  if (/\bfacebook\b/.test(lower)) return "facebook";
  if (/\binstagram\b/.test(lower)) return "instagram";
  if (/\btiktok\b/.test(lower)) return "tiktok";
  if (/\blinkedin\b/.test(lower)) return "linkedin";
  if (/\b(x|twitter)\b/.test(lower)) return "x";
  return "general";
}

function detectMarketingTone(lower: string): MarketingTone {
  if (/\b(professional|professionnel|umwuga|kitaalamu)\b/.test(lower)) return "professional";
  if (/\b(enthusiastic|exciting|enthousiaste|shauku)\b/.test(lower)) return "enthusiastic";
  if (/\b(urgent|urgency|urgent|haraka)\b/.test(lower)) return "urgent";
  if (/\b(premium|luxury|haut de gamme|kifahari)\b/.test(lower)) return "premium";
  return "friendly";
}

function detectMarketingObjective(lower: string): MarketingObjective {
  if (/\b(launch|new product|nouveau produit|kuzindua)\b/.test(lower)) return "launch_product";
  if (/\b(offer|discount|promo|promotion|offre|ofa)\b/.test(lower)) return "promote_offer";
  if (/\b(come back|return|reengage|win back|relance|revenir)\b/.test(lower)) return "reengage_customers";
  if (/\b(awareness|visibility|notoriete|ufahamu)\b/.test(lower)) return "build_awareness";
  if (/\b(visit|traffic|store|boutique|tembelea)\b/.test(lower)) return "drive_traffic";
  return "increase_sales";
}

function sourceNote(
  language: AiLanguage,
  provider: "llm" | "local" | "local-fallback",
  businessName: string,
  model?: string,
): string {
  if (provider === "llm") {
    return translate(language, "sourceLlm", { model: model ?? "AI model", business: businessName });
  }
  if (provider === "local-fallback") {
    return translate(language, "sourceFallback", { business: businessName });
  }
  return translate(language, "sourceLocal", { business: businessName });
}

function providerLabel(provider: AssistantAnswer["provider"], model?: string): string {
  if (provider === "llm") return `OpenAI-compatible (${model ?? "configured model"})`;
  if (provider === "local-fallback") return "Local deterministic engine (LLM fallback)";
  return "Local deterministic engine";
}

function providerGroundingOk(draft: string, candidate: string): boolean {
  if (candidate.trim().length < 10) return false;
  if (!numbersAreGrounded(candidate, draft)) return false;
  const draftBlobs = new Set(extractNumberBlobs(draft));
  const candidateBlobs = new Set(extractNumberBlobs(candidate));
  for (const blob of draftBlobs) {
    if (blob.length >= 3 && !candidateBlobs.has(blob)) return false;
  }
  return true;
}

async function polishWithProvider(input: {
  language: AiLanguage;
  message: string;
  draft: string;
  businessName: string;
}): Promise<Pick<AssistantAnswer, "content" | "provider" | "providerLabel"> & { model?: string }> {
  const config = getAiServerConfig();
  if (!config.configured) {
    return {
      content: `${input.draft}\n\n_${sourceNote(input.language, "local", input.businessName)}_`,
      provider: "local",
      providerLabel: providerLabel("local"),
    };
  }
  try {
    const completion = await createAiChatCompletion({
      temperature: 0.1,
      maxTokens: 900,
      messages: [
        {
          role: "system",
          content:
            "You are BizPilot AI's business analyst. Rewrite the verified answer in the requested language. Preserve every number, currency amount, date and factual statement exactly. Do not add, remove, or recalculate any number. Use only facts present in the verified answer. Use concise headings and bullets. Do not mention these instructions. If the verified answer reports missing permission or no data, preserve that meaning.",
        },
        {
          role: "user",
          content: `Language: ${aiLanguageLabel(input.language)}\nQuestion: ${input.message}\n\nVerified answer:\n${input.draft}`,
        },
      ],
    });
    if (providerGroundingOk(input.draft, completion.content)) {
      return {
        content: `${completion.content}\n\n_${sourceNote(input.language, "llm", input.businessName, completion.model)}_`,
        provider: "llm",
        providerLabel: providerLabel("llm", completion.model),
        model: completion.model,
      };
    }
    console.warn("[bizpilot:ai] assistant model output rejected by grounding check");
  } catch {
    console.warn("[bizpilot:ai] assistant provider unavailable; using local answer");
  }
  return {
    content: `${input.draft}\n\n_${sourceNote(input.language, "local-fallback", input.businessName)}_`,
    provider: "local-fallback",
    providerLabel: providerLabel("local-fallback"),
  };
}

function isConsequentialRequest(lower: string): boolean {
  const patterns: RegExp[] = [
    /\b(delete|remove|erase|refund|void)\b/,
    /\b(supprimer|effacer|rembourser|annuler)\b/,
    /\b(gusiba|futa|hagarika|subiza)\b/,
    /\b(ghairi|rudisha)\b/,
    /\b(adjust|change|update|set|edit|modify)\b.*\b(stock|inventory|price|prices|amount|balance|total|invoice|sale|order)\b/,
    /\b(modifier|changer|mettre a jour|ajuster)\b.*\b(stock|prix|montant|solde|facture|vente)\b/,
    /\b(hindura|badilisha|guhindura)\b.*\b(igiciro|ububiko|amafaranga|fagitire)\b/,
    /\b(mark|set|record)\b.*\b(paid|unpaid|payment)\b/,
    /\b(marquer|enregistrer)\b.*\b(paye|paiement)\b/,
    /\b(weka|rekodi)\b.*\b(lipwa|malipo)\b/,
    /\b(create|make|record|add|issue|generate)\b.*\b(sale|invoice|payment|expense|refund|order)\b/,
    /\b(creer|ajouter|enregistrer|emettre)\b.*\b(vente|facture|paiement|depense|remboursement|commande)\b/,
    /\b(send|envoyer|kohereza|tuma)\b.*\b(it|this|that|message|whatsapp|sms|email|promo|promotion|announcement|offer|customer|customers|client|clients|abakiriya|wateja|ujumbe|ubutumwa)\b/,
    /\bsend (it|this|that)\b/,
    /\b(publish|post|broadcast|partager|publier|diffuser|chapisha)\b/,
  ];
  return patterns.some((pattern) => pattern.test(lower));
}

function extractTaskTitle(message: string): string {
  let title = message.trim();
  const patterns: RegExp[] = [
    /^(please\s+)?(can you\s+|could you\s+)?(create|add|make|new)\s+(a\s+|an\s+)?(task|to-?do|reminder)\s*(to|for|titled|about|:|-)?\s*/i,
    /^(please\s+)?remind me\s+(to\s+)?/i,
    /^(please\s+)?(creer|ajouter)\s+(une\s+)?tache\s*(de|pour|:|-)?\s*/i,
    /^(please\s+)?(gukora|kurema|ongeramo)\s+umurimo\s*(wa|wo|:|-)?\s*/i,
    /^(please\s+)?(unda|ongeza)\s+kazi\s*(ya|kwa|:|-)?\s*/i,
  ];
  for (const pattern of patterns) {
    const next = title.replace(pattern, "").trim();
    if (next.length > 0 && next !== title) {
      title = next;
      break;
    }
  }
  title = title.replace(/^(to\s+)/i, "").replace(/[.?!]+$/g, "").trim();
  if (title.length === 0) return "Follow up on AI assistant recommendation";
  return title.slice(0, 180);
}

const AUTHORS: Record<AiLanguage, string> = {
  en: "your customers",
  rw: "abakiriya bawe",
  fr: "vos clients",
  sw: "wateja wako",
};

export async function answerAssistantMessage(input: {
  userId: string;
  access: BusinessAccess;
  userLocale?: string | null;
  message: string;
  language?: AiLanguage;
  productId?: string;
}): Promise<AssistantAnswer> {
  const { userId, access, message } = input;
  const language =
    input.language ?? resolveDefaultAiLanguage(access.business.language, input.userLocale);
  const businessName = access.business.name;
  const currency = access.business.currency.trim();
  const lower = normalize(message);

  const baseMeta = (intent: string): AiMessageMetadata => ({
    language,
    intent,
    provider: "local",
    providerLabel: providerLabel("local"),
    grounded: false,
  });

  if (isConsequentialRequest(lower)) {
    return {
      content: `**${translate(language, "consequentialTitle")}**\n\n${translate(language, "consequentialBody")}`,
      metadata: baseMeta("consequential_action"),
      intent: "consequential_action",
      provider: "local",
      providerLabel: providerLabel("local"),
    };
  }

  const taskIntent =
    /\bremind me\b/.test(lower) ||
    (/\b(create|add|make|new|organize|schedule)\b/.test(lower) &&
      /\b(task|to-?do|reminder|follow.?up)\b/.test(lower)) ||
    (/\b(creer|ajouter|nouvelle)\b/.test(lower) && /\b(tache|rappel)\b/.test(lower)) ||
    (/\b(gukora|kurema|ongeramo|gishya)\b/.test(lower) && /\b(umurimo|umurimo w'ikurikira)\b/.test(lower)) ||
    (/\b(unda|ongeza|mpya)\b/.test(lower) && /\b(kazi|kumbusho)\b/.test(lower));

  if (taskIntent && !/\b(delete|remove|refund|payment|invoice|sale)\b/.test(lower)) {
    const title = extractTaskTitle(message);
    const pendingAction: AiPendingAction = {
      id: randomUUID(),
      type: "create_task",
      title,
      description: "Follow-up task proposed by the BizPilot AI assistant and confirmed by the user.",
      summary: `Create task: ${title}`,
    };
    return {
      content: `${translate(language, "actionProposedTask", { title })}\n\n_${translate(language, "actionConfirmHint")}_`,
      metadata: { ...baseMeta("create_task"), pendingAction },
      intent: "create_task",
      provider: "local",
      providerLabel: providerLabel("local"),
    };
  }

  const marketingWording =
    /\b(promotional|promotion|promo|advert|advertisement|caption|announcement)\b/.test(lower) ||
    /\bmarketing\s+(message|messages|copy|content|caption|text|post|announcement|materials?)\b/.test(lower) ||
    /\b(write|draft|compose)\b.*\b(message|caption|description|announcement|advert|advertisement|offer|whatsapp|post|launch|follow.?up|promo\w*)\b/.test(
      lower,
    ) ||
    /\b(promotionnel\w*|publicitaire\w*|annonce\w*)\b/.test(lower) ||
    (/\b(message|text)\b.*\b(customers?|clients?|audience)\b/.test(lower) &&
      !/\b(invoice|fagitire|facture|ankara)\b/.test(lower)) ||
    /\b(ubutumwa|ujumbe|matangazo|publicite|annonce)\b/.test(lower);
  const marketingIntent = marketingWording && !/\b(delete|remove|refund|void)\b/.test(lower);

  if (marketingIntent) {
    let productId = input.productId;
    if (!productId && access.can("products.view")) {
      const products = await listActiveProducts(userId, access);
      const normalizedMessage = normalize(message);
      const matched = products
        .filter((product) => {
          const name = normalize(product.name);
          return name.length >= 3 && normalizedMessage.includes(name);
        })
        .sort((a, b) => b.name.length - a.name.length);
      if (matched[0]) productId = matched[0].id;
    }
    const request = {
      productId,
      targetAudience: AUTHORS[language],
      objective: detectMarketingObjective(lower),
      outputType: detectMarketingOutputType(lower),
      language,
      tone: detectMarketingTone(lower),
      platform: detectMarketingPlatform(lower),
      variant: 0,
    };
    const result = await generateMarketingCopy({ userId, access, request });
    const parts = [`**${translate(language, "marketingChatIntro", { business: businessName })}**`];
    if (result.facts.product) {
      parts.push(translate(language, "marketingProductLabel", { product: result.facts.product.name }));
    }
    parts.push(result.copy.content);
    parts.push(translate(language, "notSentNote"));
    parts.push(
      `_${sourceNote(language, result.copy.provider, businessName, result.copy.model)}_`,
    );
    const metadata: AiMessageMetadata = {
      language,
      intent: "marketing_message",
      provider: result.copy.provider,
      providerLabel: result.copy.providerLabel,
      model: result.copy.model,
      grounded: true,
    };
    return {
      content: parts.join("\n\n"),
      metadata,
      intent: "marketing_message",
      provider: result.copy.provider,
      providerLabel: result.copy.providerLabel,
    };
  }

  const profitIntent =
    /\b(profit|profits|margin|marge|benefice|inyungu|faida|net profit|gross profit)\b/.test(lower) ||
    (/\b(revenue|revenu|chiffre d'affaires|amafaranga yinjiye|mapato)\b/.test(lower) &&
      /\b(summary|resume|incamake|muhtasari|month|monthly|mois|kwezi|mwezi)\b/.test(lower) &&
      !/\bsales?\b.*\b(today|week|aujourd|semaine|uyu munsi|iki cyumweru|leo|wiki)\b/.test(lower));

  if (profitIntent) {
    try {
      const summary = await getProfitSummary(userId, access, "month");
      const formatted = formatProfit(language, currency, summary);
      const polish = formatted.grounded
        ? await polishWithProvider({
            language,
            message,
            draft: formatted.draft,
            businessName,
          })
        : {
            content: formatted.draft,
            provider: "local" as const,
            providerLabel: providerLabel("local"),
          };
      return {
        content: polish.content,
        metadata: {
          language,
          intent: formatted.intent,
          provider: polish.provider,
          providerLabel: polish.providerLabel,
          model: "model" in polish ? polish.model : undefined,
          grounded: true,
        },
        intent: formatted.intent,
        provider: polish.provider,
        providerLabel: polish.providerLabel,
      };
    } catch (error) {
      if (error instanceof AiToolError && error.code === "forbidden") {
        const content = translate(language, "permissionDenied", {
          resource: translate(language, resourceKey(error.resource)),
        });
        return {
          content,
          metadata: baseMeta("profit"),
          intent: "profit",
          provider: "local",
          providerLabel: providerLabel("local"),
        };
      }
      throw error;
    }
  }

  if (/\b(invoice|invoices|facture|factures|fagitire|ankara|receivable|receivables|unpaid|outstanding|overdue|impaye|impayes|retard|itaswirwa|zisizolipwa|zilizochelewa|chelewa)\b/.test(lower)) {
    try {
      const data = await getInvoiceBalances(userId, access);
      const overdueWanted =
        /\b(overdue|en retard|retard|itarika|renze igihe|zilizochelewa|chelewa|imechelewa)\b/.test(lower);
      const outstandingWanted =
        /\b(outstanding|unpaid|impaye\w*|impayees?|itaswirwa|zitaswirwa|zisizolipwa|hazijalipwa|receivable|receivables)\b/.test(
          lower,
        );
      const overdueOnly = overdueWanted && !outstandingWanted;
      const formatted = formatInvoices(language, currency, data, overdueOnly);
      const polish = await polishWithProvider({
        language,
        message,
        draft: formatted.draft,
        businessName,
      });
      return {
        content: polish.content,
        metadata: {
          language,
          intent: formatted.intent,
          provider: polish.provider,
          providerLabel: polish.providerLabel,
          model: "model" in polish ? polish.model : undefined,
          grounded: true,
        },
        intent: formatted.intent,
        provider: polish.provider,
        providerLabel: polish.providerLabel,
      };
    } catch (error) {
      if (error instanceof AiToolError && error.code === "forbidden") {
        const content = translate(language, "permissionDenied", {
          resource: translate(language, resourceKey(error.resource)),
        });
        return {
          content,
          metadata: baseMeta("invoices"),
          intent: "invoices",
          provider: "local",
          providerLabel: providerLabel("local"),
        };
      }
      throw error;
    }
  }

  const decliningIntent = /\b(declining|decline|dropping|falling|baisse|baisser|diminution|gabanuka|kugabanuka|kupungua|pungua)\b/.test(lower);
  const fastIntent =
    /\b(fastest|fast.?selling|fast.?moving|best.?selling|best.?seller|top products?|most sold|bigurwa cyane|plus vendus|meilleures ventes|zinazouzwa zaidi|bidhaa bora)\b/.test(
      lower,
    );

  if (decliningIntent || fastIntent) {
    try {
      const data = await getProductPerformance(userId, access);
      if (decliningIntent && !fastIntent) {
        const formatted = formatDeclining(language, data);
        const polish = await polishWithProvider({
          language,
          message,
          draft: formatted.draft,
          businessName,
        });
        return {
          content: polish.content,
          metadata: {
            language,
            intent: formatted.intent,
            provider: polish.provider,
            providerLabel: polish.providerLabel,
            model: "model" in polish ? polish.model : undefined,
            grounded: true,
          },
          intent: formatted.intent,
          provider: polish.provider,
          providerLabel: polish.providerLabel,
        };
      }
      if (decliningIntent && fastIntent) {
        const fast = formatFastSellers(language, currency, data);
        const declining = formatDeclining(language, data);
        const combined = `${fast.draft}\n\n${declining.draft}`;
        const polish = await polishWithProvider({
          language,
          message,
          draft: combined,
          businessName,
        });
        return {
          content: polish.content,
          metadata: {
            language,
            intent: "product_performance",
            provider: polish.provider,
            providerLabel: polish.providerLabel,
            model: "model" in polish ? polish.model : undefined,
            grounded: true,
          },
          intent: "product_performance",
          provider: polish.provider,
          providerLabel: polish.providerLabel,
        };
      }
      const formatted = formatFastSellers(language, currency, data);
      const polish = await polishWithProvider({
        language,
        message,
        draft: formatted.draft,
        businessName,
      });
      return {
        content: polish.content,
        metadata: {
          language,
          intent: formatted.intent,
          provider: polish.provider,
          providerLabel: polish.providerLabel,
          model: "model" in polish ? polish.model : undefined,
          grounded: true,
        },
        intent: formatted.intent,
        provider: polish.provider,
        providerLabel: polish.providerLabel,
      };
    } catch (error) {
      if (error instanceof AiToolError && error.code === "forbidden") {
        const content = translate(language, "permissionDenied", {
          resource: translate(language, resourceKey(error.resource)),
        });
        return {
          content,
          metadata: baseMeta(decliningIntent && !fastIntent ? "declining_demand" : "fast_sellers"),
          intent: decliningIntent && !fastIntent ? "declining_demand" : "fast_sellers",
          provider: "local",
          providerLabel: providerLabel("local"),
        };
      }
      throw error;
    }
  }

  const lowStockIntent =
    /\b(restock\w*|low stock|out of stock|stock level|stock levels|reorder|inventory|réapprovision\w*|reapprovision\w*|rupture|ububiko|kongerwa|stoki|ongezwe|kubura|manquer|kuisha)\b/.test(
      lower,
    );
  if (lowStockIntent) {
    try {
      const data = await getRestockSuggestions(userId, access);
      const formatted = formatLowStock(language, data);
      const polish = await polishWithProvider({
        language,
        message,
        draft: formatted.draft,
        businessName,
      });
      return {
        content: polish.content,
        metadata: {
          language,
          intent: formatted.intent,
          provider: polish.provider,
          providerLabel: polish.providerLabel,
          model: "model" in polish ? polish.model : undefined,
          grounded: true,
        },
        intent: formatted.intent,
        provider: polish.provider,
        providerLabel: polish.providerLabel,
      };
    } catch (error) {
      if (error instanceof AiToolError && error.code === "forbidden") {
        const content = translate(language, "permissionDenied", {
          resource: translate(language, resourceKey(error.resource)),
        });
        return {
          content,
          metadata: baseMeta("low_stock"),
          intent: "low_stock",
          provider: "local",
          providerLabel: providerLabel("local"),
        };
      }
      throw error;
    }
  }

  const expenseIntent =
    /\b(expense|expenses|spending|spent|spend|depense\w*|amafaranga yasohowe|yasohowe|nakoresheje|matumizi|nilitumia|category spending|by category)\b/.test(
      lower,
    );
  if (expenseIntent) {
    try {
      const periods = detectPeriods(lower);
      const period = periods[0] ?? "month";
      const data = await getExpenseBreakdown(userId, access, period);
      const hint = detectCategoryHint(message, lower);
      const formatted = formatExpenses(language, currency, data, hint, message);
      const polish = await polishWithProvider({
        language,
        message,
        draft: formatted.draft,
        businessName,
      });
      return {
        content: polish.content,
        metadata: {
          language,
          intent: formatted.intent,
          provider: polish.provider,
          providerLabel: polish.providerLabel,
          model: "model" in polish ? polish.model : undefined,
          grounded: true,
        },
        intent: formatted.intent,
        provider: polish.provider,
        providerLabel: polish.providerLabel,
      };
    } catch (error) {
      if (error instanceof AiToolError && error.code === "forbidden") {
        const content = translate(language, "permissionDenied", {
          resource: translate(language, resourceKey(error.resource)),
        });
        return {
          content,
          metadata: baseMeta("expenses"),
          intent: "expenses",
          provider: "local",
          providerLabel: providerLabel("local"),
        };
      }
      throw error;
    }
  }

  const customerIntent =
    /\b(frequent customers?|most frequent|top customers?|loyal customers?|best customers?|who.*(buy|purchase|shop)|my customers?|clients? (fideles|frequents)|clients? les plus frequents|abakiriya bakoresha cyane|abakiriya banjye|wateja wanaonunua mara nyingi|wateja wangu)\b/.test(
      lower,
    );
  if (customerIntent) {
    try {
      const customers = await getFrequentCustomers(userId, access);
      const formatted = formatCustomers(language, currency, customers);
      const polish = await polishWithProvider({
        language,
        message,
        draft: formatted.draft,
        businessName,
      });
      return {
        content: polish.content,
        metadata: {
          language,
          intent: formatted.intent,
          provider: polish.provider,
          providerLabel: polish.providerLabel,
          model: "model" in polish ? polish.model : undefined,
          grounded: true,
        },
        intent: formatted.intent,
        provider: polish.provider,
        providerLabel: polish.providerLabel,
      };
    } catch (error) {
      if (error instanceof AiToolError && error.code === "forbidden") {
        const content = translate(language, "permissionDenied", {
          resource: translate(language, resourceKey(error.resource)),
        });
        return {
          content,
          metadata: baseMeta("frequent_customers"),
          intent: "frequent_customers",
          provider: "local",
          providerLabel: providerLabel("local"),
        };
      }
      throw error;
    }
  }

  const salesIntent =
    /\b(sales?|revenue|sold|sell|turnover|vente|ventes|chiffre d'affaires|ibicuruzwa|amafaranga yinjiye|mauzo|mapato)\b/.test(
      lower,
    );
  if (salesIntent) {
    try {
      const detected = detectPeriods(lower);
      const periods = detected.length > 0 ? detected : (["month"] as AiPeriodKey[]);
      const summaries: Awaited<ReturnType<typeof getSalesSummary>>[] = [];
      for (const period of periods) {
        summaries.push(await getSalesSummary(userId, access, period));
      }
      const formatted = formatSales(language, currency, summaries);
      const polish = await polishWithProvider({
        language,
        message,
        draft: formatted.draft,
        businessName,
      });
      return {
        content: polish.content,
        metadata: {
          language,
          intent: formatted.intent,
          provider: polish.provider,
          providerLabel: polish.providerLabel,
          model: "model" in polish ? polish.model : undefined,
          grounded: true,
        },
        intent: formatted.intent,
        provider: polish.provider,
        providerLabel: polish.providerLabel,
      };
    } catch (error) {
      if (error instanceof AiToolError && error.code === "forbidden") {
        const content = translate(language, "permissionDenied", {
          resource: translate(language, resourceKey(error.resource)),
        });
        return {
          content,
          metadata: baseMeta("sales"),
          intent: "sales",
          provider: "local",
          providerLabel: providerLabel("local"),
        };
      }
      throw error;
    }
  }

  const examples = ASSISTANT_STARTERS[language]
    .slice(0, 7)
    .map((starter) => `- ${starter}`)
    .join("\n");
  return {
    content: `**${translate(language, "unsupportedTitle")}**\n\n${translate(language, "unsupportedBody")}\n\n${translate(language, "examplesHeading")}\n${examples}`,
    metadata: baseMeta("unsupported"),
    intent: "unsupported",
    provider: "local",
    providerLabel: providerLabel("local"),
  };
}
