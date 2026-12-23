import { z } from "zod";
import { PAYMENT_METHOD_VALUES } from "@/lib/operations";
import { uuidSchema } from "./common";

const trimmedOptional = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep this under ${max} characters.`)
    .optional()
    .transform((value) => (value && value.length > 0 ? value : undefined));

const optionalUuid = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined))
  .refine((value) => value === undefined || /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value), {
    message: "Invalid selection.",
  });

const optionalEmail = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value.toLowerCase() : undefined))
  .refine((value) => value === undefined || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value), {
    message: "Enter a valid email address.",
  });

const optionalPhone = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined))
  .refine((value) => value === undefined || /^[+()\-.\s0-9]{6,32}$/.test(value), {
    message: "Enter a valid phone number.",
  });

const optionalDateString = z
  .string()
  .trim()
  .optional()
  .transform((value) => (value && value.length > 0 ? value : undefined))
  .refine((value) => value === undefined || /^\d{4}-\d{2}-\d{2}$/.test(value), {
    message: "Use a valid date.",
  });

const money = z.coerce
  .number({ error: "Enter a valid amount." })
  .finite("Enter a valid amount.")
  .min(0, "Amount cannot be negative.")
  .max(9_999_999_999, "Amount is too large.");

const quantity = z.coerce
  .number({ error: "Enter a valid quantity." })
  .finite("Enter a valid quantity.")
  .positive("Quantity must be greater than zero.")
  .max(999_999_999, "Quantity is too large.");

export const paymentMethodSchema = z.enum(PAYMENT_METHOD_VALUES);

export const productSchema = z.object({
  name: z.string().trim().min(1, "Product name is required.").max(200, "Keep the name under 200 characters."),
  sku: trimmedOptional(80),
  barcode: trimmedOptional(80),
  categoryId: optionalUuid,
  description: trimmedOptional(2000),
  unit: z.string().trim().min(1, "Unit is required.").max(40, "Keep the unit under 40 characters.").default("unit"),
  costPrice: money,
  sellingPrice: money,
  taxRate: z.coerce.number().min(0, "Tax must be 0 or more.").max(100, "Tax cannot exceed 100%.").default(0),
  reorderLevel: z.coerce.number().min(0, "Minimum stock cannot be negative.").max(999_999_999).default(0),
  quantity: z.coerce.number().min(0, "Quantity cannot be negative.").max(999_999_999).default(0),
  trackInventory: z.boolean().default(true),
  isActive: z.boolean().default(true),
});

export const categorySchema = z.object({
  name: z.string().trim().min(1, "Category name is required.").max(120, "Keep the name under 120 characters."),
  description: trimmedOptional(500),
});

export const supplierSchema = z.object({
  name: z.string().trim().min(1, "Supplier name is required.").max(160, "Keep the name under 160 characters."),
  contactName: trimmedOptional(160),
  email: optionalEmail,
  phone: optionalPhone,
  address: trimmedOptional(500),
  notes: trimmedOptional(1000),
});

export const purchaseItemSchema = z.object({
  productId: uuidSchema,
  quantity,
  unitCost: money,
});

export const stockPurchaseSchema = z.object({
  supplierId: optionalUuid,
  reference: trimmedOptional(80),
  notes: trimmedOptional(1000),
  purchasedAt: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || !Number.isNaN(Date.parse(value)), {
      message: "Enter a valid purchase date.",
    }),
  items: z.array(purchaseItemSchema).min(1, "Add at least one product line.").max(100, "Too many line items."),
});

export const stockAdjustmentSchema = z.object({
  productId: uuidSchema,
  movementType: z.enum(["adjustment", "return", "transfer_in", "transfer_out"]).default("adjustment"),
  direction: z.enum(["in", "out"]),
  quantity,
  reason: z.string().trim().min(2, "Enter a reason for this stock change.").max(300, "Keep the reason under 300 characters."),
});

export const customerSchema = z.object({
  name: z.string().trim().min(1, "Customer name is required.").max(160, "Keep the name under 160 characters."),
  phone: optionalPhone,
  email: optionalEmail,
  address: trimmedOptional(500),
  city: trimmedOptional(120),
  country: z
    .string()
    .trim()
    .optional()
    .transform((value) => (value ? value.toUpperCase() : undefined))
    .refine((value) => value === undefined || /^[A-Z]{2}$/.test(value), {
      message: "Use a 2-letter country code.",
    }),
  customerReference: trimmedOptional(60),
  notes: trimmedOptional(2000),
  isActive: z.boolean().default(true),
});

export const customerInteractionSchema = z.object({
  customerId: uuidSchema,
  interactionType: z.enum(["call", "email", "meeting", "note", "follow_up", "other"]).default("note"),
  subject: trimmedOptional(160),
  notes: z.string().trim().min(1, "Add a note about the interaction.").max(2000, "Keep notes under 2000 characters."),
  occurredAt: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || !Number.isNaN(Date.parse(value)), {
      message: "Enter a valid date and time.",
    }),
});

export const saleItemInputSchema = z.object({
  productId: uuidSchema,
  quantity,
  discount: z.coerce.number().min(0, "Line discount cannot be negative.").max(9_999_999_999).default(0),
  unitPrice: money.optional(),
});

export const saleSchema = z
  .object({
    businessId: uuidSchema,
    customerId: optionalUuid,
    notes: trimmedOptional(1000),
    discountTotal: z.coerce.number().min(0, "Order discount cannot be negative.").default(0),
    paidAmount: z.coerce.number().min(0, "Amount paid cannot be negative.").default(0),
    paymentMethod: z
      .string()
      .trim()
      .optional()
      .transform((value) => (value && value.length > 0 ? value : undefined))
      .refine(
        (value) => value === undefined || (PAYMENT_METHOD_VALUES as readonly string[]).includes(value),
        { message: "Choose a valid payment method." },
      ),
    paymentReference: trimmedOptional(120),
    idempotencyKey: uuidSchema,
    items: z.array(saleItemInputSchema).min(1, "Add at least one product line.").max(100, "Too many line items."),
  });

export const saleUpdateSchema = z.object({
  businessId: uuidSchema,
  saleId: uuidSchema,
  customerId: optionalUuid,
  notes: trimmedOptional(1000),
  discountTotal: z.coerce.number().min(0, "Order discount cannot be negative.").default(0),
  items: z.array(saleItemInputSchema).min(1, "Add at least one product line.").max(100, "Too many line items."),
});

export const voidSaleSchema = z.object({
  businessId: uuidSchema,
  saleId: uuidSchema,
  reason: z.string().trim().min(2, "Enter a reason for voiding this sale.").max(500, "Keep the reason under 500 characters."),
});

export const paymentMethodsConfigSchema = z.object({
  methods: z
    .array(paymentMethodSchema)
    .min(1, "Keep at least one payment method enabled.")
    .max(PAYMENT_METHOD_VALUES.length),
});

export const taskSchema = z.object({
  businessId: uuidSchema,
  title: z.string().trim().min(1, "Task title is required.").max(200, "Keep the title under 200 characters."),
  description: trimmedOptional(2000),
  dueDate: optionalDateString,
  priority: z.enum(["low", "normal", "high"]).default("normal"),
});

export const taskUpdateSchema = z.object({
  businessId: uuidSchema,
  taskId: uuidSchema,
  status: z.enum(["pending", "completed"]),
});

export const idActionSchema = z.object({
  businessId: uuidSchema,
  id: uuidSchema,
});

export const toggleActiveSchema = z.object({
  businessId: uuidSchema,
  id: uuidSchema,
  active: z.boolean(),
});

export const categoryUpdateSchema = categorySchema.extend({
  categoryId: uuidSchema,
  isActive: z.boolean().default(true),
});

export const supplierUpdateSchema = supplierSchema.extend({
  supplierId: uuidSchema,
  isActive: z.boolean().default(true),
});

export const saleSearchSchema = z.object({
  q: z.string().trim().max(120).optional().default(""),
  from: optionalDateString,
  to: optionalDateString,
  status: z.enum(["all", "completed", "cancelled", "refunded", "draft"]).optional().default("all"),
});

export type ProductInput = z.infer<typeof productSchema>;
export type SaleInput = z.infer<typeof saleSchema>;
export type SaleUpdateInput = z.infer<typeof saleUpdateSchema>;
