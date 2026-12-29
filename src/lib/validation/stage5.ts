import { z } from "zod";
import { emailSchema, uuidSchema } from "./common";

export const billingCycleSchema = z.enum(["monthly", "yearly"]);

export const planChangeSchema = z.object({
  businessId: uuidSchema,
  planId: uuidSchema,
  billingCycle: billingCycleSchema,
});

export const renewalPreferenceSchema = z.object({
  businessId: uuidSchema,
  autoRenew: z.boolean(),
});

export const cancelSubscriptionSchema = z.object({
  businessId: uuidSchema,
  mode: z.enum(["period_end", "immediate"]),
  reason: z
    .string()
    .trim()
    .max(500, "Keep the reason under 500 characters.")
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});

export const supportRequestSchema = z.object({
  businessId: uuidSchema,
  subject: z
    .string()
    .trim()
    .min(3, "Enter a short subject.")
    .max(160, "Keep the subject under 160 characters."),
  body: z
    .string()
    .trim()
    .min(10, "Describe the issue with at least 10 characters.")
    .max(4000, "Keep the description under 4000 characters."),
});

export const teamMemberRoleSchema = z.object({
  businessId: uuidSchema,
  memberId: uuidSchema,
  roleId: uuidSchema,
});

export const teamMemberStatusSchema = z.object({
  businessId: uuidSchema,
  memberId: uuidSchema,
  status: z.enum(["active", "suspended", "removed"]),
});

export const teamAddMemberSchema = z.object({
  businessId: uuidSchema,
  email: emailSchema,
  roleId: uuidSchema,
});

export const invitationActionSchema = z.object({
  invitationId: uuidSchema,
});

export const notificationActionSchema = z.object({
  businessId: uuidSchema,
  notificationId: uuidSchema,
  action: z.enum(["read", "unread"]),
});

export const notificationBulkSchema = z.object({
  businessId: uuidSchema,
  action: z.literal("mark_all_read"),
});

export const NOTIFICATION_CHANNELS = ["in_app", "email", "sms", "whatsapp"] as const;
export const NOTIFICATION_EVENT_TYPES = [
  "low_inventory",
  "new_sale",
  "invoice_overdue",
  "account_update",
  "subscription_change",
  "support_request",
] as const;

export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export type NotificationEventType = (typeof NOTIFICATION_EVENT_TYPES)[number];

export const notificationPreferencesSchema = z.object({
  businessId: uuidSchema,
  preferences: z.record(z.string(), z.boolean()),
});

export const planLimitsSchema = z
  .string()
  .trim()
  .min(2, "Limits must be a JSON object.")
  .transform((value, ctx) => {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        ctx.addIssue({ code: "custom", message: "Limits must be a JSON object of numbers." });
        return z.NEVER;
      }
      const result: Record<string, number> = {};
      for (const [key, raw] of Object.entries(parsed as Record<string, unknown>)) {
        if (!/^[a-z][a-z0-9_]*$/.test(key)) {
          ctx.addIssue({ code: "custom", message: `Invalid limit key: ${key}` });
          return z.NEVER;
        }
        const num = typeof raw === "number" ? raw : Number(raw);
        if (!Number.isFinite(num) || num < 0) {
          ctx.addIssue({ code: "custom", message: `Limit ${key} must be a non-negative number.` });
          return z.NEVER;
        }
        result[key] = Math.trunc(num);
      }
      if (Object.keys(result).length === 0) {
        ctx.addIssue({ code: "custom", message: "Add at least one limit." });
        return z.NEVER;
      }
      return result;
    } catch {
      ctx.addIssue({ code: "custom", message: "Limits must be valid JSON." });
      return z.NEVER;
    }
  });

export const planFeaturesSchema = z
  .string()
  .trim()
  .min(2, "Features must be a JSON object.")
  .transform((value, ctx) => {
    try {
      const parsed = JSON.parse(value) as unknown;
      if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
        ctx.addIssue({ code: "custom", message: "Features must be a JSON object of booleans." });
        return z.NEVER;
      }
      const result: Record<string, boolean> = {};
      for (const [key, raw] of Object.entries(parsed as Record<string, unknown>)) {
        if (!/^[a-z][a-z0-9_]*$/.test(key)) {
          ctx.addIssue({ code: "custom", message: `Invalid feature key: ${key}` });
          return z.NEVER;
        }
        if (typeof raw !== "boolean") {
          ctx.addIssue({ code: "custom", message: `Feature ${key} must be true or false.` });
          return z.NEVER;
        }
        result[key] = raw;
      }
      if (Object.keys(result).length === 0) {
        ctx.addIssue({ code: "custom", message: "Add at least one feature flag." });
        return z.NEVER;
      }
      return result;
    } catch {
      ctx.addIssue({ code: "custom", message: "Features must be valid JSON." });
      return z.NEVER;
    }
  });

export const adminPlanSchema = z.object({
  planId: z.union([uuidSchema, z.literal("")]).optional(),
  code: z
    .string()
    .trim()
    .toLowerCase()
    .min(2, "Plan code is required.")
    .max(40, "Keep the plan code under 40 characters.")
    .regex(/^[a-z0-9_]+$/, "Use lowercase letters, numbers, and underscores."),
  name: z.string().trim().min(1, "Plan name is required.").max(80, "Keep the name under 80 characters."),
  description: z
    .string()
    .trim()
    .max(500, "Keep the description under 500 characters.")
    .optional()
    .transform((value) => value ?? ""),
  priceMonthly: z.coerce.number().min(0, "Price cannot be negative.").max(1_000_000),
  priceYearly: z.coerce.number().min(0, "Price cannot be negative.").max(10_000_000),
  currency: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{3}$/, "Use a 3-letter currency code."),
  trialDays: z.coerce.number().int().min(0).max(365),
  sortOrder: z.coerce.number().int().min(0).max(10000),
  isActive: z.boolean(),
  limits: planLimitsSchema,
  features: planFeaturesSchema,
});

export const adminSubscriptionUpdateSchema = z.object({
  businessId: uuidSchema,
  planId: uuidSchema,
  status: z.enum(["trialing", "active", "pending_payment", "past_due", "canceled", "expired"]),
  billingCycle: billingCycleSchema,
  autoRenew: z.boolean(),
});

export const adminSupportUpdateSchema = z.object({
  requestId: uuidSchema,
  status: z.enum(["open", "in_progress", "resolved", "closed"]),
  resolutionNotes: z
    .string()
    .trim()
    .max(2000, "Keep notes under 2000 characters.")
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined)),
});

export const adminErrorResolveSchema = z.object({
  errorId: uuidSchema,
  resolved: z.boolean(),
});
