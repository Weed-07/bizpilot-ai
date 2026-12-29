"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { hasActivePlanFeature } from "@/lib/billing/plans";
import { todayInTimeZone } from "@/lib/date-range";
import { isUniqueViolation, withUserContext, type DbTransaction } from "@/lib/db/tenant";
import {
  cancelInvoiceSchema,
  invoiceIdSchema,
  invoiceSchema,
  invoiceUpdateSchema,
  recordPaymentSchema,
  type InvoiceInput,
  type InvoiceItemInput,
} from "@/lib/validation/finance";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import { readString } from "./helpers";
import { ActionError, roundMoney, toErrorFormState } from "./errors";
import type { FormState } from "./state";

type ProductRow = {
  id: string;
  name: string;
  selling_price: string | number;
  tax_rate: string | number;
  is_active: boolean;
};

type InvoiceRow = {
  id: string;
  invoice_number: string;
  status: string;
  total: string | number;
  due_date: string | Date;
};

function parseItemsJson(raw: string): unknown {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function mapInvoiceError(error: unknown, fallback: string): FormState {
  if (error instanceof ActionError) {
    return {
      status: "error",
      message: error.message,
      fieldErrors: error.fieldErrors,
      code: error.code,
    };
  }
  if (isUniqueViolation(error)) {
    return {
      status: "error",
      message: "An invoice with that detail already exists.",
      code: "duplicate",
    };
  }
  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    (error as { code?: unknown }).code === "42501"
  ) {
    return {
      status: "error",
      code: "forbidden",
      message:
        "This change was blocked by workspace permissions or your current subscription plan's feature access. Check your plan in Subscription settings.",
    };
  }
  return toErrorFormState(error, fallback, "invoices");
}

async function nextInvoiceNumber(tx: DbTransaction, businessId: string): Promise<string> {
  const rows = await tx<Array<{ last_number: string | number }>>`
    insert into public.invoice_counters (business_id, last_number)
    values (${businessId}::uuid, 1)
    on conflict (business_id) do update
      set last_number = public.invoice_counters.last_number + 1,
          updated_at = now()
    returning last_number
  `;
  const last = Number(rows[0]?.last_number ?? 1);
  return `INV-${String(last).padStart(6, "0")}`;
}

async function computeInvoicePayload(
  tx: DbTransaction,
  businessId: string,
  input: InvoiceInput,
  currency: string,
): Promise<{
  lines: Array<{
    productId: string | null;
    description: string;
    quantity: number;
    unitPrice: number;
    discount: number;
    taxRate: number;
    lineTotal: number;
  }>;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  total: number;
}> {
  if (input.customerId) {
    const customers = await tx<Array<{ id: string }>>`
      select id from public.customers
      where business_id = ${businessId}::uuid and id = ${input.customerId}::uuid
      limit 1
    `;
    if (!customers[0]) {
      throw new ActionError("The selected customer was not found in this business.", {
        fieldErrors: { customerId: "Choose a customer from this business." },
      });
    }
  }

  const productIds = Array.from(
    new Set(
      input.items
        .map((item: InvoiceItemInput) => item.productId)
        .filter((id): id is string => Boolean(id)),
    ),
  ).sort();
  const products = productIds.length > 0
    ? await tx<ProductRow[]>`
        select id, name, selling_price, tax_rate, is_active
        from public.products
        where business_id = ${businessId}::uuid
          and id = any(${productIds}::uuid[])
        order by id
      `
    : [];
  const productMap = new Map(products.map((product) => [product.id, product]));
  if (productMap.size !== productIds.length) {
    throw new ActionError("One or more selected products could not be found in this business.", {
      fieldErrors: { items: "Choose products that belong to this business." },
    });
  }

  let subtotal = 0;
  let itemDiscounts = 0;
  let taxTotal = 0;
  const lines = input.items.map((item, index) => {
    const product = item.productId ? productMap.get(item.productId) : undefined;
    if (item.productId && !product) {
      throw new ActionError("One or more selected products could not be found in this business.", {
        fieldErrors: { items: "Choose products that belong to this business." },
      });
    }
    if (product && !product.is_active) {
      throw new ActionError(`"${product.name}" is archived and cannot be added to a new invoice.`, {
        fieldErrors: { items: `${product.name} is archived.` },
      });
    }
    const description = product ? product.name : (item.description ?? "").trim();
    if (!description) {
      throw new ActionError("Each custom line needs a description.", {
        fieldErrors: { items: `Line ${index + 1} needs a description.` },
      });
    }
    const quantity = item.quantity;
    const unitPrice = roundMoney(item.unitPrice);
    const base = roundMoney(quantity * unitPrice);
    const discount = roundMoney(item.discount);
    if (discount > base) {
      throw new ActionError(`Discount on "${description}" cannot exceed the line amount.`, {
        fieldErrors: { items: `Discount on ${description} is larger than the line amount.` },
      });
    }
    const taxable = roundMoney(base - discount);
    const taxRate = product ? Number(product.tax_rate) : item.taxRate;
    const lineTax = roundMoney((taxable * taxRate) / 100);
    const lineTotal = roundMoney(taxable + lineTax);
    subtotal = roundMoney(subtotal + base);
    itemDiscounts = roundMoney(itemDiscounts + discount);
    taxTotal = roundMoney(taxTotal + lineTax);
    return {
      productId: product ? product.id : null,
      description,
      quantity,
      unitPrice,
      discount,
      taxRate,
      lineTotal,
    };
  });

  const orderDiscount = roundMoney(input.discountTotal);
  const maxOrderDiscount = roundMoney(subtotal - itemDiscounts);
  if (orderDiscount > maxOrderDiscount) {
    throw new ActionError("The invoice discount cannot exceed the remaining subtotal.", {
      fieldErrors: { discountTotal: "Discount is larger than the discounted subtotal." },
    });
  }
  const discountTotal = roundMoney(itemDiscounts + orderDiscount);
  const total = roundMoney(subtotal - discountTotal + taxTotal);
  if (total < 0) {
    throw new ActionError("The invoice total cannot be negative.", {
      fieldErrors: { items: "Review the line items and discounts." },
    });
  }
  void currency;
  return { lines, subtotal, discountTotal, taxTotal, total };
}

function readInvoiceForm(formData: FormData) {
  return {
    businessId: readString(formData, "businessId"),
    customerId: readString(formData, "customerId") || undefined,
    issueDate: readString(formData, "issueDate"),
    dueDate: readString(formData, "dueDate"),
    status: readString(formData, "status") || "pending",
    discountTotal: readString(formData, "discountTotal") || "0",
    notes: readString(formData, "notes") || undefined,
    items: parseItemsJson(readString(formData, "items")),
  };
}

export async function createInvoiceAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("invoices.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to create invoices in this workspace.",
    };
  }
  if (!(await hasActivePlanFeature(user.id, access.business.id, "invoices"))) {
    return {
      status: "error",
      code: "plan_feature",
      message:
        "Invoices are not included in your current plan. Upgrade to the Business plan or higher in Subscription settings to create invoices.",
    };
  }
  const parsed = invoiceSchema.safeParse(readInvoiceForm(formData));
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted invoice details and try again.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;
  const currency = access.business.currency.trim();

  let invoiceId: string | null = null;
  try {
    invoiceId = await withUserContext(user.id, async (tx) => {
      const payload = await computeInvoicePayload(tx, access.business.id, input, currency);
      const newId = randomUUID();
      const invoiceNumber = await nextInvoiceNumber(tx, access.business.id);
      await tx`
        insert into public.invoices (
          id, business_id, customer_id, invoice_number, status, issue_date, due_date,
          currency, subtotal, discount_total, tax_total, total, notes, created_by
        )
        values (
          ${newId}::uuid,
          ${access.business.id}::uuid,
          ${input.customerId ?? null}::uuid,
          ${invoiceNumber},
          ${input.status}::public.invoice_status,
          ${input.issueDate}::date,
          ${input.dueDate}::date,
          ${currency},
          ${payload.subtotal},
          ${payload.discountTotal},
          ${payload.taxTotal},
          ${payload.total},
          ${input.notes ?? null},
          ${user.id}::uuid
        )
      `;
      for (const line of payload.lines) {
        await tx`
          insert into public.invoice_items (
            business_id, invoice_id, product_id, description, quantity, unit_price,
            discount, tax_rate, line_total
          )
          values (
            ${access.business.id}::uuid,
            ${newId}::uuid,
            ${line.productId}::uuid,
            ${line.description},
            ${line.quantity},
            ${line.unitPrice},
            ${line.discount},
            ${line.taxRate},
            ${line.lineTotal}
          )
        `;
      }
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "invoice.created",
        entityType: "invoice",
        entityId: newId,
        metadata: {
          invoice_number: invoiceNumber,
          total: payload.total,
          status: input.status,
          item_count: payload.lines.length,
        },
      });
      return newId;
    });
  } catch (error) {
    return mapInvoiceError(error, "We could not create the invoice right now. Please try again.");
  }

  if (!invoiceId) {
    return { status: "error", message: "We could not create the invoice right now. Please try again." };
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  redirect(`/app/${access.business.id}/invoices/${invoiceId}?created=1`);
}

export async function updateInvoiceAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("invoices.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to edit invoices in this workspace.",
    };
  }
  if (!access.can("payments.view")) {
    return {
      status: "error",
      code: "forbidden",
      message:
        "Editing invoices requires permission to view payment records so existing payments are protected.",
    };
  }
  const parsed = invoiceUpdateSchema.safeParse({
    ...readInvoiceForm(formData),
    invoiceId: readString(formData, "invoiceId"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted invoice details and try again.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;
  const currency = access.business.currency.trim();

  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<InvoiceRow[]>`
        select id, invoice_number, status::text as status, total, due_date
        from public.invoices
        where business_id = ${access.business.id}::uuid and id = ${input.invoiceId}::uuid
        limit 1
        for update
      `;
      const existing = rows[0];
      if (!existing) throw new ActionError("Invoice not found in this business.");
      if (existing.status === "cancelled" || existing.status === "void") {
        throw new ActionError("Cancelled invoices are read-only.");
      }
      if (existing.status === "paid") {
        throw new ActionError("Paid invoices cannot be edited.");
      }
      const paymentRows = await tx<Array<{ paid: string | number; count: string | number }>>`
        select coalesce(sum(amount), 0) as paid, count(*) as count
        from public.payments
        where business_id = ${access.business.id}::uuid and invoice_id = ${input.invoiceId}::uuid
      `;
      if (Number(paymentRows[0]?.count ?? 0) > 0) {
        throw new ActionError(
          "This invoice already has payments recorded. Editing line items is locked to keep payment records consistent.",
        );
      }

      const payload = await computeInvoicePayload(tx, access.business.id, input, currency);
      await tx`
        update public.invoices
        set customer_id = ${input.customerId ?? null}::uuid,
            status = ${input.status}::public.invoice_status,
            issue_date = ${input.issueDate}::date,
            due_date = ${input.dueDate}::date,
            subtotal = ${payload.subtotal},
            discount_total = ${payload.discountTotal},
            tax_total = ${payload.taxTotal},
            total = ${payload.total},
            notes = ${input.notes ?? null}
        where business_id = ${access.business.id}::uuid and id = ${input.invoiceId}::uuid
      `;
      await tx`
        delete from public.invoice_items
        where business_id = ${access.business.id}::uuid and invoice_id = ${input.invoiceId}::uuid
      `;
      for (const line of payload.lines) {
        await tx`
          insert into public.invoice_items (
            business_id, invoice_id, product_id, description, quantity, unit_price,
            discount, tax_rate, line_total
          )
          values (
            ${access.business.id}::uuid,
            ${input.invoiceId}::uuid,
            ${line.productId}::uuid,
            ${line.description},
            ${line.quantity},
            ${line.unitPrice},
            ${line.discount},
            ${line.taxRate},
            ${line.lineTotal}
          )
        `;
      }
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "invoice.updated",
        entityType: "invoice",
        entityId: input.invoiceId,
        metadata: {
          invoice_number: existing.invoice_number,
          previous_total: Number(existing.total),
          new_total: payload.total,
          status: input.status,
        },
      });
    });
  } catch (error) {
    return mapInvoiceError(error, "We could not update the invoice right now. Please try again.");
  }

  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Invoice updated." };
}

export async function issueInvoiceAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("invoices.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to issue invoices in this workspace.",
    };
  }
  const parsed = invoiceIdSchema.safeParse({
    businessId,
    invoiceId: readString(formData, "invoiceId"),
  });
  if (!parsed.success) {
    return { status: "error", message: "Invalid invoice selection." };
  }
  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<InvoiceRow[]>`
        select id, invoice_number, status::text as status, total, due_date
        from public.invoices
        where business_id = ${access.business.id}::uuid and id = ${parsed.data.invoiceId}::uuid
        limit 1
        for update
      `;
      const existing = rows[0];
      if (!existing) throw new ActionError("Invoice not found in this business.");
      if (existing.status !== "draft") {
        throw new ActionError("Only draft invoices can be marked as pending.");
      }
      await tx`
        update public.invoices
        set status = 'pending'::public.invoice_status
        where business_id = ${access.business.id}::uuid and id = ${parsed.data.invoiceId}::uuid
      `;
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "invoice.issued",
        entityType: "invoice",
        entityId: parsed.data.invoiceId,
        metadata: { invoice_number: existing.invoice_number },
      });
    });
  } catch (error) {
    return mapInvoiceError(error, "Could not issue the invoice.");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Invoice marked as pending." };
}

export async function cancelInvoiceAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("invoices.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to cancel invoices in this workspace.",
    };
  }
  if (!access.can("payments.view")) {
    return {
      status: "error",
      code: "forbidden",
      message:
        "Cancelling invoices requires permission to view payment records so invoices with payments are protected.",
    };
  }
  const parsed = cancelInvoiceSchema.safeParse({
    businessId,
    invoiceId: readString(formData, "invoiceId"),
    reason: readString(formData, "reason") || undefined,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Invalid invoice cancellation request.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<InvoiceRow[]>`
        select id, invoice_number, status::text as status, total, due_date
        from public.invoices
        where business_id = ${access.business.id}::uuid and id = ${parsed.data.invoiceId}::uuid
        limit 1
        for update
      `;
      const existing = rows[0];
      if (!existing) throw new ActionError("Invoice not found in this business.");
      if (existing.status === "cancelled" || existing.status === "void") {
        throw new ActionError("This invoice is already cancelled.");
      }
      if (existing.status === "paid") {
        throw new ActionError("Paid invoices cannot be cancelled.");
      }
      const paymentRows = await tx<Array<{ count: string | number; paid: string | number }>>`
        select count(*) as count, coalesce(sum(amount), 0) as paid
        from public.payments
        where business_id = ${access.business.id}::uuid and invoice_id = ${parsed.data.invoiceId}::uuid
      `;
      if (Number(paymentRows[0]?.count ?? 0) > 0) {
        throw new ActionError(
          "This invoice has payments recorded and cannot be cancelled. Keep it open until the balance is settled.",
        );
      }
      await tx`
        update public.invoices
        set status = 'cancelled'::public.invoice_status,
            cancelled_reason = ${parsed.data.reason ?? null}
        where business_id = ${access.business.id}::uuid and id = ${parsed.data.invoiceId}::uuid
      `;
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "invoice.cancelled",
        entityType: "invoice",
        entityId: parsed.data.invoiceId,
        metadata: { invoice_number: existing.invoice_number, reason: parsed.data.reason ?? null },
      });
    });
  } catch (error) {
    return mapInvoiceError(error, "Could not cancel the invoice.");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Invoice cancelled." };
}

export async function recordInvoicePaymentAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("payments.manage")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to record payments in this workspace.",
    };
  }
  if (!access.can("payments.view")) {
    return {
      status: "error",
      code: "forbidden",
      message: "Recording payments requires permission to view existing payments so balances stay accurate.",
    };
  }
  const parsed = recordPaymentSchema.safeParse({
    businessId,
    invoiceId: readString(formData, "invoiceId"),
    amount: readString(formData, "amount"),
    paidAt: readString(formData, "paidAt") || undefined,
    method: readString(formData, "method"),
    reference: readString(formData, "reference") || undefined,
    notes: readString(formData, "notes") || undefined,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted payment details and try again.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;

  try {
    await withUserContext(user.id, async (tx) => {
      const invoiceRows = await tx<
        Array<{
          id: string;
          invoice_number: string;
          status: string;
          customer_id: string | null;
          currency: string;
          total: string | number;
          due_date: string | Date;
        }>
      >`
        select id, invoice_number, status::text as status, customer_id, currency, total, due_date
        from public.invoices
        where business_id = ${access.business.id}::uuid and id = ${input.invoiceId}::uuid
        limit 1
        for update
      `;
      const invoice = invoiceRows[0];
      if (!invoice) throw new ActionError("Invoice not found in this business.");
      if (invoice.status === "draft") {
        throw new ActionError("Issue the invoice before recording a payment.");
      }
      if (invoice.status === "cancelled" || invoice.status === "void") {
        throw new ActionError("Cancelled invoices cannot receive payments.");
      }

      const businessRows = await tx<Array<{ enabled_payment_methods: string[] }>>`
        select enabled_payment_methods::text[] as enabled_payment_methods
        from public.businesses
        where id = ${access.business.id}::uuid
        limit 1
      `;
      const enabledMethods = businessRows[0]?.enabled_payment_methods ?? [];
      if (!enabledMethods.includes(input.method)) {
        throw new ActionError("That payment method is disabled for this business.", {
          fieldErrors: { method: "Choose an enabled payment method." },
        });
      }

      const paidRows = await tx<Array<{ paid: string | number }>>`
        select coalesce(sum(amount), 0) as paid
        from public.payments
        where business_id = ${access.business.id}::uuid and invoice_id = ${input.invoiceId}::uuid
      `;
      const alreadyPaid = roundMoney(Number(paidRows[0]?.paid ?? 0));
      const total = roundMoney(Number(invoice.total));
      const currentBalance = roundMoney(Math.max(total - alreadyPaid, 0));
      if (currentBalance <= 0) {
        throw new ActionError("This invoice is already fully paid.");
      }
      const amount = roundMoney(input.amount);
      if (amount > currentBalance) {
        throw new ActionError(
          `Payment cannot exceed the outstanding balance of ${currentBalance.toFixed(2)}.`,
          { fieldErrors: { amount: "Amount is larger than the outstanding balance." } },
        );
      }

      let paidAt = new Date();
      if (input.paidAt) {
        const parsedDate = new Date(input.paidAt);
        if (Number.isNaN(parsedDate.getTime())) {
          throw new ActionError("Enter a valid payment date.", {
            fieldErrors: { paidAt: "Enter a valid payment date." },
          });
        }
        paidAt = parsedDate;
      }

      await tx`
        insert into public.payments (
          business_id, invoice_id, customer_id, amount, currency, method, reference,
          notes, paid_at, created_by
        )
        values (
          ${access.business.id}::uuid,
          ${input.invoiceId}::uuid,
          ${invoice.customer_id ?? null}::uuid,
          ${amount},
          ${invoice.currency.trim()},
          ${input.method}::public.payment_method,
          ${input.reference ?? null},
          ${input.notes ?? null},
          ${paidAt},
          ${user.id}::uuid
        )
      `;

      const newPaid = roundMoney(alreadyPaid + amount);
      const rawDue = invoice.due_date;
      const dueDate =
        typeof rawDue === "string"
          ? rawDue.slice(0, 10)
          : new Date(rawDue.getTime() - rawDue.getTimezoneOffset() * 0).toISOString().slice(0, 10);
      const today = todayInTimeZone(access.business.timezone);
      const balance = roundMoney(Math.max(total - newPaid, 0));
      let newStatus: "paid" | "overdue" | "partially_paid" | "pending" = "pending";
      if (balance <= 0.004) newStatus = "paid";
      else if (dueDate < today) newStatus = "overdue";
      else if (newPaid > 0.004) newStatus = "partially_paid";

      await tx`
        update public.invoices
        set status = ${newStatus}::public.invoice_status
        where business_id = ${access.business.id}::uuid and id = ${input.invoiceId}::uuid
      `;

      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "payment.recorded",
        entityType: "payment",
        entityId: input.invoiceId,
        metadata: {
          invoice_number: invoice.invoice_number,
          amount,
          method: input.method,
          reference: input.reference ?? null,
          new_balance: balance,
          new_status: newStatus,
        },
      });
    });
  } catch (error) {
    return mapInvoiceError(error, "Could not record the payment. Please try again.");
  }

  revalidatePath(`/app/${access.business.id}`, "layout");
  return {
    status: "success",
    message: "Payment recorded and invoice balance updated.",
  };
}
