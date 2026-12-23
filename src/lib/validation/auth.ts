import { z } from "zod";
import {
  LANGUAGE_CODES,
  TIMEZONES,
} from "@/lib/constants";
import {
  emailSchema,
  fieldErrorsFromZod,
  newPasswordSchema,
  optionalPhone,
  optionalText,
  uuidSchema,
} from "./common";

export const registerSchema = z
  .object({
    fullName: z
      .string()
      .trim()
      .min(2, "Enter your full name.")
      .max(160, "Full name is too long."),
    email: emailSchema,
    password: newPasswordSchema,
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required.").max(128, "Password is too long."),
  next: z.string().optional(),
});

export const forgotPasswordSchema = z.object({
  email: emailSchema,
});

export const resetPasswordSchema = z
  .object({
    token: z.string().optional(),
    password: newPasswordSchema,
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export const resendVerificationSchema = z.object({
  email: emailSchema,
});

export const verifyEmailSchema = z.object({
  token: z.string().min(16, "Verification link is invalid.").max(512, "Verification link is invalid."),
});

export const profileSchema = z.object({
  fullName: z
    .string()
    .trim()
    .min(2, "Enter your full name.")
    .max(160, "Full name is too long."),
  phone: optionalPhone,
  locale: z.enum(LANGUAGE_CODES, { message: "Choose a language." }),
  timezone: z.enum(TIMEZONES as [string, ...string[]], { message: "Choose a timezone." }),
  avatarUrl: z
    .string()
    .trim()
    .max(2048, "URL is too long.")
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined))
    .refine((value) => value === undefined || /^https?:\/\//.test(value), {
      message: "Enter a valid http(s) URL.",
    }),
});

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().max(128, "Password is too long.").optional(),
    password: newPasswordSchema,
    confirmPassword: z.string().min(1, "Confirm your password."),
  })
  .refine((data) => data.password === data.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match.",
  });

export const onboardingStepBusinessSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Business name must be at least 2 characters.")
    .max(120, "Business name must be 120 characters or fewer."),
  category: z.enum([
    "retail", "wholesale", "restaurant", "pharmacy", "salon",
    "services", "manufacturing", "agriculture", "technology", "other",
  ]),
  size: z.enum(["solo", "micro", "small", "medium", "large"]),
  country: z.enum([
    "RW", "BI", "CD", "KE", "UG", "TZ", "NG", "ZA", "GH", "ET", "SN", "EG", "MA",
    "AE", "IN", "GB", "FR", "DE", "US", "CA", "AU",
  ]),
});

export const onboardingStepLocationSchema = z.object({
  city: z.string().trim().min(1, "City is required.").max(120, "City is too long."),
  address: optionalText(240),
  language: z.enum(LANGUAGE_CODES),
  currency: z.enum([
    "RWF", "USD", "EUR", "GBP", "KES", "UGX", "TZS", "NGN", "ZAR", "CDF",
    "CAD", "AUD", "INR", "AED",
  ]),
  timezone: z.enum(TIMEZONES as [string, ...string[]]),
});

export const onboardingStepContactSchema = z.object({
  contactEmail: emailSchema,
  contactPhone: optionalPhone,
  website: z
    .string()
    .trim()
    .max(300, "Website is too long.")
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined))
    .refine((value) => value === undefined || /^https?:\/\/[^\s]+\.[^\s]+/.test(value), {
      message: "Enter a full URL starting with http:// or https://",
    }),
});

export const onboardingStepPlanSchema = z.object({
  planId: uuidSchema,
});

export const onboardingSchema = onboardingStepBusinessSchema
  .extend(onboardingStepLocationSchema.shape)
  .extend(onboardingStepContactSchema.shape)
  .extend(onboardingStepPlanSchema.shape)
  .extend({
    idempotencyKey: uuidSchema,
  });

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;
export type ProfileInput = z.infer<typeof profileSchema>;
export type OnboardingInput = z.infer<typeof onboardingSchema>;

export { fieldErrorsFromZod };
