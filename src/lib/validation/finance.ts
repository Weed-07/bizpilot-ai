import { z } from "zod";
import { PAYMENT_METHOD_VALUES } from "@/lib/operations";
import { uuidSchema } from "./common";

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function isRealDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

const optionalText = (max: number) =>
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

const money = z.coerce
  .number({ error: "Enter a valid amount." })
  .finite("Enter a valid amount.")
  .min(0, "Amount cannot be negative.")
  .max(9_999_999_999, "Amount is too large.");

const positiveMoney = z.coerce
  .number({ error: "Enter a valid amount." })
  .finite("Enter a valid amount.")
  .positive("Amount must be greater than zero.")
  .max(9_999_999_999, "Amount is too large.");

const quantity = z.coerce
  .number({ error: "Enter a valid quantity." })
  .finite("Enter a valid quantity.")
  .positive("Quantity must be greater than zero.")
  .max(999_999_999, "Quantity is too large.");

export const PAYMENT_METHOD_VALUES_ARRAY = PAYMENT_METHOD_VALUES as unknown as [
  string,
  ...string[],
];

export const paymentMethodSchema = z.enum(PAYMENT_METHOD_VALUES_ARRAY);

export const invoiceItemInputSchema = z
  .object({
    productId: optionalUuid,
    description: optionalText(300),
    quantity,
    unitPrice: money,
    discount: money.default(0),
    taxRate: z.coerce.number().min(0, "Tax cannot be negative.").max(100, "Tax cannot exceed 100%.").default(0),
  })
  .refine((item) => Boolean(item.productId) || Boolean(item.description), {
    message: "Describe a custom line item or choose a product.",
    path: ["description"],
  });

export const invoiceSchema = z
  .object({
    businessId: uuidSchema,
    customerId: optionalUuid,
    issueDate: z.string().trim().refine(isRealDate, "Enter a valid issue date."),
    dueDate: z.string().trim().refine(isRealDate, "Enter a valid due date."),
    status: z.enum(["draft", "pending"]).default("pending"),
    discountTotal: money.default(0),
    notes: optionalText(1000),
    items: z.array(invoiceItemInputSchema).min(1, "Add at least one invoice line.").max(100, "Too many line items."),
  })
  .refine((value) => value.dueDate >= value.issueDate, {
    message: "Due date must be on or after the issue date.",
    path: ["dueDate"],
  });

export const invoiceUpdateSchema = invoiceSchema.extend({
  invoiceId: uuidSchema,
});

export const cancelInvoiceSchema = z.object({
  businessId: uuidSchema,
  invoiceId: uuidSchema,
  reason: optionalText(500),
});

export const invoiceIdSchema = z.object({
  businessId: uuidSchema,
  invoiceId: uuidSchema,
});

export const recordPaymentSchema = z.object({
  businessId: uuidSchema,
  invoiceId: uuidSchema,
  amount: positiveMoney,
  paidAt: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || !Number.isNaN(Date.parse(value)), {
      message: "Enter a valid payment date.",
    }),
  method: paymentMethodSchema,
  reference: optionalText(120),
  notes: optionalText(500),
});

export const expenseSchema = z.object({
  businessId: uuidSchema,
  category: z.string().trim().min(1, "Choose or enter a category.").max(80, "Keep the category under 80 characters."),
  description: z.string().trim().min(1, "Describe the expense.").max(300, "Keep the description under 300 characters."),
  amount: positiveMoney,
  paidAt: z
    .string()
    .trim()
    .optional()
    .refine((value) => !value || !Number.isNaN(Date.parse(value)), {
      message: "Enter a valid expense date.",
    }),
  paymentMethod: paymentMethodSchema.default("cash"),
  reference: optionalText(120),
  notes: optionalText(1000),
});

export const expenseUpdateSchema = expenseSchema.extend({
  expenseId: uuidSchema,
});

export const expenseIdSchema = z.object({
  businessId: uuidSchema,
  expenseId: uuidSchema,
});

export const archiveExpenseSchema = z.object({
  businessId: uuidSchema,
  expenseId: uuidSchema,
  archived: z.boolean(),
});

export type InvoiceInput = z.infer<typeof invoiceSchema>;
export type InvoiceItemInput = z.infer<typeof invoiceItemInputSchema>;
export type ExpenseInput = z.infer<typeof expenseSchema>;
export type RecordPaymentInput = z.infer<typeof recordPaymentSchema>;
