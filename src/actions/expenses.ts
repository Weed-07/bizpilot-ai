"use server";

import { randomUUID } from "crypto";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireBusinessAccess } from "@/lib/auth/guards";
import { writeAuditLog } from "@/lib/audit";
import { hasActivePlanFeature } from "@/lib/billing/plans";
import { withUserContext, type DbTransaction } from "@/lib/db/tenant";
import { LogoStorageError } from "@/lib/storage";
import {
  deleteExpenseReceipt,
  uploadExpenseReceipt,
  type UploadedExpenseReceipt,
} from "@/lib/storage/expense-receipts";
import {
  archiveExpenseSchema,
  expenseIdSchema,
  expenseSchema,
  expenseUpdateSchema,
} from "@/lib/validation/finance";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import { readString } from "./helpers";
import { ActionError, roundMoney, toErrorFormState } from "./errors";
import type { FormState } from "./state";

function parseExpenseDate(raw: string | undefined): Date {
  if (!raw) return new Date();
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    const parsed = new Date(`${trimmed}T12:00:00.000Z`);
    if (Number.isNaN(parsed.getTime())) {
      throw new ActionError("Enter a valid expense date.", {
        fieldErrors: { paidAt: "Enter a valid expense date." },
      });
    }
    return parsed;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new ActionError("Enter a valid expense date.", {
      fieldErrors: { paidAt: "Enter a valid expense date." },
    });
  }
  return parsed;
}

async function resolveCategory(
  tx: DbTransaction,
  businessId: string,
  categoryInput: string,
): Promise<string> {
  const trimmed = categoryInput.trim();
  const existing = await tx<Array<{ name: string }>>`
    select name from public.expense_categories
    where business_id = ${businessId}::uuid and lower(name) = lower(${trimmed})
    limit 1
  `;
  if (existing[0]) return existing[0].name;
  await tx`
    insert into public.expense_categories (business_id, name, is_default)
    values (${businessId}::uuid, ${trimmed}, false)
    on conflict (business_id, (lower(name))) do nothing
  `;
  return trimmed;
}

async function readUploadedReceipt(
  formData: FormData,
  businessId: string,
): Promise<{ uploaded: UploadedExpenseReceipt | null; error?: string }> {
  const entry = formData.get("receipt");
  if (!(entry instanceof File) || entry.size === 0) return { uploaded: null };
  try {
    return { uploaded: await uploadExpenseReceipt({ file: entry, businessId }) };
  } catch (error) {
    if (error instanceof LogoStorageError) return { uploaded: null, error: error.message };
    return { uploaded: null, error: "Could not process the receipt upload." };
  }
}

function localReceiptFromUrl(url: string | null, businessId: string): UploadedExpenseReceipt | null {
  if (!url) return null;
  const prefix = `/api/uploads/expenses/${businessId}/`;
  if (!url.startsWith(prefix)) return null;
  const filename = url.slice(prefix.length);
  if (!filename) return null;
  return { url, key: `${businessId}/${filename}`, provider: "local" };
}

function mapExpenseError(error: unknown, fallback: string): FormState {
  if (error instanceof ActionError) {
    return { status: "error", message: error.message, fieldErrors: error.fieldErrors, code: error.code };
  }
  if (typeof error === "object" && error !== null && "code" in error) {
    const code = String((error as { code?: unknown }).code ?? "");
    if (code === "23503") {
      return {
        status: "error",
        message: "This expense references a record that no longer exists.",
        code: "reference",
      };
    }
    if (code === "42501") {
      return {
        status: "error",
        code: "forbidden",
        message:
          "This change was blocked by workspace permissions or your current subscription plan's feature access. Check your plan in Subscription settings.",
      };
    }
  }
  return toErrorFormState(error, fallback, "expenses");
}

function readExpenseForm(formData: FormData) {
  return {
    businessId: readString(formData, "businessId"),
    category: readString(formData, "category"),
    description: readString(formData, "description"),
    amount: readString(formData, "amount"),
    paidAt: readString(formData, "paidAt") || undefined,
    paymentMethod: readString(formData, "paymentMethod") || "cash",
    reference: readString(formData, "reference") || undefined,
    notes: readString(formData, "notes") || undefined,
  };
}

export async function createExpenseAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("expenses.manage") || !access.can("expenses.view")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to record expenses in this workspace.",
    };
  }
  if (!(await hasActivePlanFeature(user.id, access.business.id, "expenses"))) {
    return {
      status: "error",
      code: "plan_feature",
      message:
        "Expenses are not included in your current plan. Upgrade to the Business plan or higher in Subscription settings to track expenses.",
    };
  }
  const parsed = expenseSchema.safeParse(readExpenseForm(formData));
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted expense details and try again.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;
  const paidAt = parseExpenseDate(input.paidAt);
  const currency = access.business.currency.trim();

  const upload = await readUploadedReceipt(formData, businessId);
  if (upload.error) {
    return { status: "error", message: upload.error, fieldErrors: { receipt: upload.error } };
  }

  let expenseId: string | null = null;
  try {
    expenseId = await withUserContext(user.id, async (tx) => {
      const category = await resolveCategory(tx, access.business.id, input.category);
      const newId = randomUUID();
      await tx`
        insert into public.expenses (
          id, business_id, category, description, amount, currency, paid_at,
          payment_method, reference, notes, receipt_url, created_by
        )
        values (
          ${newId}::uuid,
          ${access.business.id}::uuid,
          ${category},
          ${input.description},
          ${roundMoney(input.amount)},
          ${currency},
          ${paidAt},
          ${input.paymentMethod}::public.payment_method,
          ${input.reference ?? null},
          ${input.notes ?? null},
          ${upload.uploaded?.url ?? null},
          ${user.id}::uuid
        )
      `;
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "expense.created",
        entityType: "expense",
        entityId: newId,
        metadata: {
          category,
          amount: roundMoney(input.amount),
          payment_method: input.paymentMethod,
          has_receipt: Boolean(upload.uploaded),
        },
      });
      return newId;
    });
  } catch (error) {
    if (upload.uploaded) await deleteExpenseReceipt(upload.uploaded);
    return mapExpenseError(error, "Could not record the expense. Please try again.");
  }

  if (!expenseId) {
    if (upload.uploaded) await deleteExpenseReceipt(upload.uploaded);
    return { status: "error", message: "Could not record the expense. Please try again." };
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  redirect(`/app/${access.business.id}/expenses/${expenseId}?created=1`);
}

export async function updateExpenseAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("expenses.manage") || !access.can("expenses.view")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to edit expenses in this workspace.",
    };
  }
  const parsed = expenseUpdateSchema.safeParse({
    ...readExpenseForm(formData),
    expenseId: readString(formData, "expenseId"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted expense details and try again.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }
  const input = parsed.data;
  let paidAt: Date;
  try {
    paidAt = parseExpenseDate(input.paidAt);
  } catch (error) {
    return mapExpenseError(error, "Enter a valid expense date.");
  }

  const upload = await readUploadedReceipt(formData, businessId);
  if (upload.error) {
    return { status: "error", message: upload.error, fieldErrors: { receipt: upload.error } };
  }
  const removeReceipt = formData.get("removeReceipt") === "on";

  let oldReceipt: UploadedExpenseReceipt | null = null;
  try {
    await withUserContext(user.id, async (tx) => {
      const existingRows = await tx<Array<{ id: string; receipt_url: string | null; category: string }>>`
        select id, receipt_url, category
        from public.expenses
        where business_id = ${access.business.id}::uuid and id = ${input.expenseId}::uuid
        limit 1
        for update
      `;
      const existing = existingRows[0];
      if (!existing) throw new ActionError("Expense not found in this business.");

      const category = await resolveCategory(tx, access.business.id, input.category);
      const newReceiptUrl = upload.uploaded
        ? upload.uploaded.url
        : removeReceipt
          ? null
          : existing.receipt_url;

      await tx`
        update public.expenses
        set category = ${category},
            description = ${input.description},
            amount = ${roundMoney(input.amount)},
            paid_at = ${paidAt},
            payment_method = ${input.paymentMethod}::public.payment_method,
            reference = ${input.reference ?? null},
            notes = ${input.notes ?? null},
            receipt_url = ${newReceiptUrl}
        where business_id = ${access.business.id}::uuid and id = ${input.expenseId}::uuid
      `;

      if (existing.receipt_url && existing.receipt_url !== newReceiptUrl) {
        oldReceipt = localReceiptFromUrl(existing.receipt_url, access.business.id);
      }

      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "expense.updated",
        entityType: "expense",
        entityId: input.expenseId,
        metadata: {
          category,
          amount: roundMoney(input.amount),
          payment_method: input.paymentMethod,
          has_receipt: Boolean(newReceiptUrl),
        },
      });
    });
  } catch (error) {
    if (upload.uploaded) await deleteExpenseReceipt(upload.uploaded);
    return mapExpenseError(error, "Could not update the expense. Please try again.");
  }

  if (oldReceipt) await deleteExpenseReceipt(oldReceipt);
  revalidatePath(`/app/${access.business.id}`, "layout");
  return { status: "success", message: "Expense updated." };
}

export async function setExpenseArchivedAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("expenses.manage") || !access.can("expenses.view")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to archive expenses in this workspace.",
    };
  }
  const parsed = archiveExpenseSchema.safeParse({
    businessId,
    expenseId: readString(formData, "expenseId"),
    archived: readString(formData, "archived") === "true",
  });
  if (!parsed.success) {
    return { status: "error", message: "Invalid expense selection." };
  }
  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<Array<{ id: string; description: string }>>`
        update public.expenses
        set archived_at = ${parsed.data.archived ? new Date() : null}
        where business_id = ${access.business.id}::uuid and id = ${parsed.data.expenseId}::uuid
        returning id, description
      `;
      if (!rows[0]) throw new ActionError("Expense not found in this business.");
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: parsed.data.archived ? "expense.archived" : "expense.restored",
        entityType: "expense",
        entityId: parsed.data.expenseId,
        metadata: { description: rows[0].description },
      });
    });
  } catch (error) {
    return mapExpenseError(error, "Could not update the expense.");
  }
  revalidatePath(`/app/${access.business.id}`, "layout");
  return {
    status: "success",
    message: parsed.data.archived ? "Expense archived." : "Expense restored.",
  };
}

export async function deleteExpenseAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const businessId = readString(formData, "businessId");
  const { user, access } = await requireBusinessAccess(businessId);
  if (!access.can("expenses.manage") || !access.can("expenses.view")) {
    return {
      status: "error",
      code: "forbidden",
      message: "You do not have permission to delete expenses in this workspace.",
    };
  }
  const parsed = expenseIdSchema.safeParse({
    businessId,
    expenseId: readString(formData, "expenseId"),
  });
  if (!parsed.success) return { status: "error", message: "Invalid expense selection." };

  let oldReceipt: UploadedExpenseReceipt | null = null;
  try {
    await withUserContext(user.id, async (tx) => {
      const rows = await tx<Array<{ id: string; description: string; amount: string | number; receipt_url: string | null }>>`
        delete from public.expenses
        where business_id = ${access.business.id}::uuid and id = ${parsed.data.expenseId}::uuid
        returning id, description, amount, receipt_url
      `;
      const deleted = rows[0];
      if (!deleted) throw new ActionError("Expense not found in this business.");
      oldReceipt = localReceiptFromUrl(deleted.receipt_url, access.business.id);
      await writeAuditLog(tx, {
        businessId: access.business.id,
        actorUserId: user.id,
        action: "expense.deleted",
        entityType: "expense",
        entityId: parsed.data.expenseId,
        metadata: { description: deleted.description, amount: Number(deleted.amount) },
      });
    });
  } catch (error) {
    return mapExpenseError(error, "Could not delete the expense.");
  }
  if (oldReceipt) await deleteExpenseReceipt(oldReceipt);
  revalidatePath(`/app/${access.business.id}`, "layout");
  redirect(`/app/${access.business.id}/expenses?deleted=1`);
}
