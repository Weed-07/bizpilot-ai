import "server-only";
import type { BusinessAccess } from "@/lib/auth/guards";
import { formatAmount } from "@/lib/utils";
import { createAiChatCompletion, getAiServerConfig } from "./config";
import { numbersAreGrounded } from "./grounding";
import {
  MARKETING_OBJECTIVES,
  MARKETING_OUTPUT_TYPES,
  MARKETING_PLATFORMS,
  MARKETING_TONES,
  aiLanguageLabel,
  type AiLanguage,
  type MarketingObjective,
  type MarketingOutputType,
  type MarketingPlatform,
  type MarketingTone,
} from "./options";
import { getActiveProduct } from "./tools";
import type { AiProductOption } from "./types";

export type MarketingGenerateInput = {
  productId?: string;
  targetAudience: string;
  objective: MarketingObjective;
  outputType: MarketingOutputType;
  language: AiLanguage;
  tone: MarketingTone;
  platform: MarketingPlatform;
  additionalDetails?: string;
  variant?: number;
};

export type MarketingFacts = {
  businessName: string;
  currency: string;
  product?: AiProductOption;
};

export type MarketingCopyResult = {
  content: string;
  provider: "llm" | "local" | "local-fallback";
  providerLabel: string;
  model?: string;
};

type LanguageBank = {
  forAudience: string;
  productLine: string;
  priceLine: string;
  detailsLine: string;
  businessWide: string;
  offerFallback: string;
  followupThanks: string;
  followupLine: string;
  newArrival: string;
  specialOfferTitle: string;
  greetings: [string, string];
  ctas: [string, string, string];
  objectiveLines: Record<MarketingObjective, string>;
  toneOpeners: Record<MarketingTone, [string, string]>;
};

const BANKS: Record<AiLanguage, LanguageBank> = {
  en: {
    forAudience: "For {audience}.",
    productLine: "Product: {product}",
    priceLine: "Price: {price}",
    detailsLine: "Details: {details}",
    businessWide: "Discover what {business} has to offer.",
    offerFallback: "Contact us for current offer details and availability.",
    followupThanks: "Thank you for choosing {business}.",
    followupLine: "We would love to hear how things are going and help you with your next order.",
    newArrival: "New at {business}!",
    specialOfferTitle: "Special offer from {business}!",
    greetings: ["Hello!", "Hi there!"],
    ctas: [
      "Message us today to learn more.",
      "Contact us to order or ask a question.",
      "We look forward to hearing from you.",
    ],
    objectiveLines: {
      increase_sales: "We have something great to help you get more value from {business}.",
      launch_product: "Introducing our latest addition, now available at {business}.",
      promote_offer: "Take a look at our current offer at {business}.",
      reengage_customers: "We would love to welcome you back to {business}.",
      build_awareness: "Discover what {business} can do for you.",
      drive_traffic: "Visit or message {business} today.",
    },
    toneOpeners: {
      friendly: ["Hi there! 👋", "Hello from {business}! 😊"],
      professional: ["Hello,", "Greetings from {business}."],
      enthusiastic: ["Great news! 🎉", "Exciting update from {business}! 🚀"],
      urgent: ["Don't miss this —", "Limited-time update from {business}:"],
      premium: ["Experience the difference at {business}.", "A refined choice from {business}."],
    },
  },
  rw: {
    forAudience: "Ku {audience}.",
    productLine: "Igicuruzwa: {product}",
    priceLine: "Igiciro: {price}",
    detailsLine: "Ibisobanuro: {details}",
    businessWide: "Menya ibyo {business} ishobora kugukorera.",
    offerFallback: "Twandikire umenye amahirwe ariho n'uko wabona serivisi.",
    followupThanks: "Murakoze guhitamo {business}.",
    followupLine: "Twifuza kumva uko byagendeye no kugufasha ku gicuruzwa gikurikira.",
    newArrival: "Bishya muri {business}!",
    specialOfferTitle: "Amahirwe yihariye muri {business}!",
    greetings: ["Muraho!", "Mwaramutse!"],
    ctas: [
      "Duhamagare cyangwa utwandikire uyu munsi kugira ngo umenye byinshi.",
      "Twandikire kugura cyangwa kubaza ikibazo.",
      "Turifuza kumva ibyo utekereza.",
    ],
    objectiveLines: {
      increase_sales: "Dufite ibintu byiza bizagufasha kubona agaciro kenshi muri {business}.",
      launch_product: "Tumenyesha ibicuruzwa bishya ubu biboneka muri {business}.",
      promote_offer: "Reba amahirwe ariho ubu muri {business}.",
      reengage_customers: "Twifuza kukwakira nanone muri {business}.",
      build_awareness: "Menya ibyo {business} ishobora kugukorera.",
      drive_traffic: "Sura cyangwa utwandikire {business} uyu munsi.",
    },
    toneOpeners: {
      friendly: ["Muraho! 👋", "Murakaza neza muri {business}! 😊"],
      professional: ["Muraho,", "Intashya nziza ziva muri {business}."],
      enthusiastic: ["Amakuru mashya! 🎉", "Impinduka nziza muri {business}! 🚀"],
      urgent: ["Ntutegereze —", "Ubutumwa bwihutirwa buva muri {business}:"],
      premium: ["Sura ubwiza bwihariye muri {business}.", "Guhitamo byiza muri {business}."],
    },
  },
  fr: {
    forAudience: "Pour {audience}.",
    productLine: "Produit : {product}",
    priceLine: "Prix : {price}",
    detailsLine: "Détails : {details}",
    businessWide: "Découvrez ce que {business} peut vous offrir.",
    offerFallback: "Contactez-nous pour connaître les détails et la disponibilité de l'offre en cours.",
    followupThanks: "Merci d'avoir choisi {business}.",
    followupLine: "Nous serions ravis de savoir comment cela se passe et de vous aider pour votre prochaine commande.",
    newArrival: "Nouveau chez {business} !",
    specialOfferTitle: "Offre spéciale chez {business} !",
    greetings: ["Bonjour !", "Salut !"],
    ctas: [
      "Écrivez-nous dès aujourd'hui pour en savoir plus.",
      "Contactez-nous pour commander ou poser une question.",
      "Nous avons hâte de vous lire.",
    ],
    objectiveLines: {
      increase_sales: "Nous avons de quoi vous aider à profiter davantage de {business}.",
      launch_product: "Voici notre nouveauté, désormais disponible chez {business}.",
      promote_offer: "Découvrez notre offre actuelle chez {business}.",
      reengage_customers: "Nous serions heureux de vous accueillir de nouveau chez {business}.",
      build_awareness: "Découvrez tout ce que {business} peut faire pour vous.",
      drive_traffic: "Rendez-nous visite ou écrivez-nous aujourd'hui chez {business}.",
    },
    toneOpeners: {
      friendly: ["Bonjour ! 👋", "Un petit bonjour de {business} ! 😊"],
      professional: ["Bonjour,", "Un message de {business}."],
      enthusiastic: ["Bonne nouvelle ! 🎉", "Une nouveauté passionnante chez {business} ! 🚀"],
      urgent: ["Ne manquez pas cela —", "Information importante de {business} :"],
      premium: ["Vivez une expérience différente chez {business}.", "Un choix raffiné chez {business}."],
    },
  },
  sw: {
    forAudience: "Kwa ajili ya {audience}.",
    productLine: "Bidhaa: {product}",
    priceLine: "Bei: {price}",
    detailsLine: "Maelezo: {details}",
    businessWide: "Gundua kile {business} inaweza kukupa.",
    offerFallback: "Wasiliana nasi kupata maelezo na upatikanaji wa ofa ya sasa.",
    followupThanks: "Asante kwa kuchagua {business}.",
    followupLine: "Tungependa kusikia maendeleo yako na kukusaidia kwenye oda yako ijayo.",
    newArrival: "Mpya kwa {business}!",
    specialOfferTitle: "Ofa maalum kutoka {business}!",
    greetings: ["Habari!", "Hujambo!"],
    ctas: [
      "Tuma ujumbe leo kupata maelezo zaidi.",
      "Wasiliana nasi kuagiza au kuuliza swali.",
      "Tunatarajia kusikia kutoka kwako.",
    ],
    objectiveLines: {
      increase_sales: "Tuna kitu kizuri kikikusaidie kupata manufaa zaidi kutoka {business}.",
      launch_product: "Tunakuletea bidhaa mpya, sasa inapatikana kwa {business}.",
      promote_offer: "Angalia ofa yetu ya sasa kwa {business}.",
      reengage_customers: "Tungependa kukukaribisha tena kwa {business}.",
      build_awareness: "Gundua kile {business} inaweza kukufanyia.",
      drive_traffic: "Tembelea au tuma ujumbe kwa {business} leo.",
    },
    toneOpeners: {
      friendly: ["Habari! 👋", "Salamu kutoka {business}! 😊"],
      professional: ["Habari,", "Taarifa kutoka {business}."],
      enthusiastic: ["Habari njema! 🎉", "Taarifa ya kusisimua kutoka {business}! 🚀"],
      urgent: ["Usikose hii —", "Taarifa ya haraka kutoka {business}:"],
      premium: ["Pata uzoefu wa kipekee kwa {business}.", "Chaguo la hali ya juu kutoka {business}."],
    },
  },
};

function fill(template: string, vars: Record<string, string>): string {
  let text = template;
  for (const [key, value] of Object.entries(vars)) {
    text = text.replaceAll(`{${key}}`, value);
  }
  return text;
}

function slugTag(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]/g, "");
}

function tagsFor(input: MarketingGenerateInput, facts: MarketingFacts): string {
  if (
    input.platform === "whatsapp" ||
    !["social_caption", "promotional_announcement", "product_launch", "special_offer"].includes(input.outputType)
  ) {
    return "";
  }
  const tags = new Set<string>();
  const businessTag = slugTag(facts.businessName);
  if (businessTag.length >= 3) tags.add(`#${businessTag}`);
  if (facts.product) {
    const productTag = slugTag(facts.product.name);
    if (productTag.length >= 3) tags.add(`#${productTag}`);
  }
  return Array.from(tags).join(" ");
}

export function composeLocalMarketingCopy(
  input: MarketingGenerateInput,
  facts: MarketingFacts,
): string {
  const bank = BANKS[input.language];
  const variant = ((input.variant ?? 0) % 2 + 2) % 2;
  const vars = {
    business: facts.businessName,
    audience: input.targetAudience,
  };
  const opener = fill(bank.toneOpeners[input.tone][variant], vars);
  const cta = bank.ctas[(variant + (input.variant ?? 0)) % bank.ctas.length];
  const objectiveLine = fill(bank.objectiveLines[input.objective], vars);
  const audienceLine = fill(bank.forAudience, vars);
  const details = input.additionalDetails?.trim();
  const detailsLine = details ? fill(bank.detailsLine, { details }) : null;
  const productLine = facts.product
    ? fill(bank.productLine, { product: facts.product.name })
    : null;
  const priceLine = facts.product
    ? fill(bank.priceLine, { price: formatAmount(facts.product.sellingPrice, facts.currency) })
    : null;
  const hasProduct = Boolean(facts.product);
  const sections: string[][] = [];

  if (input.outputType === "social_caption") {
    sections.push([opener]);
    sections.push([objectiveLine]);
    sections.push([audienceLine]);
    const offerLines: string[] = [];
    if (facts.product) {
      offerLines.push(productLine!);
      if (facts.product.description?.trim()) offerLines.push(facts.product.description.trim());
      offerLines.push(priceLine!);
    } else {
      offerLines.push(fill(bank.businessWide, vars));
    }
    sections.push(offerLines);
    if (detailsLine) sections.push([detailsLine]);
    sections.push([cta]);
    const tags = tagsFor(input, facts);
    if (tags) sections.push([tags]);
  } else if (input.outputType === "product_description") {
    if (facts.product) {
      const lines = [
        optsTitle(facts.product.name),
        facts.product.description?.trim() || objectiveLine,
        priceLine!,
        audienceLine,
      ];
      if (detailsLine) lines.push(detailsLine);
      lines.push(cta);
      sections.push(lines.filter(Boolean));
    } else {
      sections.push([fill(bank.businessWide, vars)]);
      sections.push([objectiveLine, audienceLine]);
      if (detailsLine) sections.push([detailsLine]);
      sections.push([cta]);
    }
  } else if (input.outputType === "promotional_announcement") {
    sections.push([opener]);
    sections.push([objectiveLine, audienceLine]);
    sections.push(
      hasProduct
        ? [productLine!, priceLine!, detailsLine].filter((line): line is string => Boolean(line))
        : [fill(bank.businessWide, vars), detailsLine].filter((line): line is string => Boolean(line)),
    );
    sections.push([cta]);
    const tags = tagsFor(input, facts);
    if (tags) sections.push([tags]);
  } else if (input.outputType === "whatsapp_message") {
    sections.push([bank.greetings[variant]]);
    sections.push([objectiveLine]);
    sections.push([audienceLine]);
    sections.push(
      hasProduct
        ? [productLine!, facts.product?.description?.trim(), priceLine!].filter(
            (line): line is string => Boolean(line),
          )
        : [fill(bank.businessWide, vars)],
    );
    if (detailsLine) sections.push([detailsLine]);
    sections.push([cta]);
  } else if (input.outputType === "special_offer") {
    sections.push([fill(bank.specialOfferTitle, vars)]);
    sections.push([opener]);
    sections.push([objectiveLine, audienceLine]);
    sections.push(
      hasProduct
        ? [productLine!, priceLine!]
        : [fill(bank.businessWide, vars)],
    );
    sections.push([detailsLine ?? bank.offerFallback]);
    sections.push([cta]);
    const tags = tagsFor(input, facts);
    if (tags) sections.push([tags]);
  } else if (input.outputType === "product_launch") {
    sections.push([fill(bank.newArrival, vars)]);
    sections.push([opener]);
    sections.push(hasProduct ? [productLine!, facts.product?.description?.trim()].filter((line): line is string => Boolean(line)) : [objectiveLine]);
    if (hasProduct) {
      sections.push([objectiveLine]);
      sections.push([priceLine!]);
    }
    sections.push([audienceLine]);
    if (detailsLine) sections.push([detailsLine]);
    sections.push([cta]);
    const tags = tagsFor(input, facts);
    if (tags) sections.push([tags]);
  } else {
    // customer_followup
    sections.push([bank.greetings[variant]]);
    sections.push([fill(bank.followupThanks, vars)]);
    sections.push([hasProduct ? productLine! : fill(bank.followupLine, vars)]);
    if (hasProduct && facts.product?.description?.trim()) sections.push([facts.product.description.trim()]);
    if (hasProduct) sections.push([bank.followupLine]);
    if (detailsLine) sections.push([detailsLine]);
    sections.push([cta]);
  }

  return sections
    .map((lines) => lines.join("\n"))
    .filter((section) => section.trim().length > 0)
    .join("\n\n");
}

function optsTitle(name: string): string {
  return name.trim();
}

function providerLabelFor(provider: MarketingCopyResult["provider"], model?: string): string {
  if (provider === "llm") return `OpenAI-compatible (${model ?? "configured model"})`;
  if (provider === "local-fallback") return "Local deterministic engine (LLM fallback)";
  return "Local deterministic engine";
}

export async function resolveMarketingFacts(
  userId: string,
  access: BusinessAccess,
  input: MarketingGenerateInput,
): Promise<MarketingFacts> {
  const facts: MarketingFacts = {
    businessName: access.business.name,
    currency: access.business.currency.trim(),
  };
  if (input.productId) {
    facts.product = await getActiveProduct(userId, access, input.productId);
  }
  return facts;
}

export async function generateMarketingCopy(input: {
  userId: string;
  access: BusinessAccess;
  request: MarketingGenerateInput;
}): Promise<{ copy: MarketingCopyResult; facts: MarketingFacts }> {
  const { userId, access, request } = input;
  const facts = await resolveMarketingFacts(userId, access, request);
  const localContent = composeLocalMarketingCopy(request, facts);
  const config = getAiServerConfig();

  if (!config.configured) {
    return {
      facts,
      copy: {
        content: localContent,
        provider: "local",
        providerLabel: providerLabelFor("local"),
      },
    };
  }

  try {
    const outputLabel =
      MARKETING_OUTPUT_TYPES.find((item) => item.value === request.outputType)?.label ?? request.outputType;
    const objectiveLabel =
      MARKETING_OBJECTIVES.find((item) => item.value === request.objective)?.label ?? request.objective;
    const toneLabel = MARKETING_TONES.find((item) => item.value === request.tone)?.label ?? request.tone;
    const platformLabel =
      MARKETING_PLATFORMS.find((item) => item.value === request.platform)?.label ?? request.platform;
    const factsBlock = [
      `Business name: ${facts.businessName}`,
      `Output type: ${outputLabel}`,
      `Objective: ${objectiveLabel}`,
      `Target audience: ${request.targetAudience}`,
      `Tone: ${toneLabel}`,
      `Platform: ${platformLabel}`,
      `Language: ${aiLanguageLabel(request.language)}`,
      facts.product
        ? `Selected product: ${facts.product.name}${facts.product.sku ? ` (SKU ${facts.product.sku})` : ""}`
        : "Selected product: none (business-wide message)",
      facts.product ? `Product price: ${formatAmount(facts.product.sellingPrice, facts.currency)}` : null,
      facts.product?.description ? `Product description: ${facts.product.description}` : null,
      request.additionalDetails ? `Additional details supplied by the user: ${request.additionalDetails}` : null,
      `Verified draft (contains only grounded facts):\n${localContent}`,
    ]
      .filter((line): line is string => Boolean(line))
      .join("\n");

    const completion = await createAiChatCompletion({
      temperature: 0.7,
      maxTokens: 700,
      messages: [
        {
          role: "system",
          content:
            "You are BizPilot AI's marketing copywriter for small businesses. Write ready-to-share copy in the requested language and tone for the requested platform. Use ONLY facts in the supplied verified draft. Never invent or change prices, discounts, percentages, dates, phone numbers, addresses, websites, claims, or guarantees. Do not mention that you are an AI. Return the copy only, with no preamble.",
        },
        {
          role: "user",
          content: `${factsBlock}\n\nWrite variation ${((request.variant ?? 0) % 3) + 1}. Keep the same grounded facts and make the wording fresh.`,
        },
      ],
    });

    const allowedSource = [
      localContent,
      facts.businessName,
      request.targetAudience,
      facts.product?.name ?? "",
      facts.product?.description ?? "",
      request.additionalDetails ?? "",
    ].join("\n");

    if (completion.content.length > 20 && numbersAreGrounded(completion.content, allowedSource)) {
      return {
        facts,
        copy: {
          content: completion.content,
          provider: "llm",
          providerLabel: providerLabelFor("llm", completion.model),
          model: completion.model,
        },
      };
    }
    console.warn("[bizpilot:ai] marketing model output rejected by grounding check", {
      reason: completion.content.length <= 20 ? "too_short" : "numeric_grounding",
    });
  } catch {
    console.warn("[bizpilot:ai] marketing provider unavailable; using local copy");
  }

  return {
    facts,
    copy: {
      content: localContent,
      provider: "local-fallback",
      providerLabel: providerLabelFor("local-fallback"),
    },
  };
}
