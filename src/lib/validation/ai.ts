import { z } from "zod";
import {
  AI_LANGUAGE_VALUES,
  MARKETING_OBJECTIVE_VALUES,
  MARKETING_OUTPUT_TYPE_VALUES,
  MARKETING_PLATFORM_VALUES,
  MARKETING_TONE_VALUES,
} from "@/lib/ai/options";
import { uuidSchema } from "./common";

const optionalUuid = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined))
  .refine(
    (value) =>
      value === undefined ||
      /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value),
    { message: "Invalid selection." },
  );

const optionalTrimmed = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined));

export const aiChatSchema = z.object({
  conversationId: optionalUuid,
  message: z
    .string()
    .trim()
    .min(1, "Write a question for the assistant.")
    .max(2000, "Keep your message under 2,000 characters."),
  language: z.enum(AI_LANGUAGE_VALUES).optional(),
  productId: optionalUuid,
});

export const aiConversationCreateSchema = z.object({
  title: optionalTrimmed(160),
});

export const aiConversationRenameSchema = z.object({
  title: z
    .string()
    .trim()
    .min(1, "Enter a conversation title.")
    .max(160, "Keep the title under 160 characters."),
});

export const aiActionSchema = z.object({
  conversationId: uuidSchema,
  messageId: uuidSchema,
  decision: z.enum(["confirm", "cancel"]),
});

export const marketingGenerateSchema = z.object({
  productId: optionalUuid,
  targetAudience: z
    .string()
    .trim()
    .min(2, "Describe the target audience.")
    .max(160, "Keep the audience under 160 characters."),
  objective: z.enum(MARKETING_OBJECTIVE_VALUES),
  outputType: z.enum(MARKETING_OUTPUT_TYPE_VALUES),
  language: z.enum(AI_LANGUAGE_VALUES),
  tone: z.enum(MARKETING_TONE_VALUES),
  platform: z.enum(MARKETING_PLATFORM_VALUES),
  additionalDetails: optionalTrimmed(600),
  variant: z.coerce.number().int().min(0).max(9).optional().default(0),
});

export type AiChatInput = z.infer<typeof aiChatSchema>;
export type MarketingGenerateInput = z.infer<typeof marketingGenerateSchema>;
