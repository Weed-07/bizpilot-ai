"use client";

import { useActionState, useState } from "react";
import { initialFormState, type FormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { PAYMENT_METHODS } from "@/lib/operations";

export type ExpenseFormCategory = { id: string; name: string; isDefault: boolean };

export type ExpenseFormInitial = {
  id: string;
  category: string;
  description: string;
  amount: number;
  currency: string;
  paidAt: string;
  paymentMethod: string;
  reference: string | null;
  notes: string | null;
  receiptUrl: string | null;
};

export function ExpenseForm({
  businessId,
  currency,
  categories,
  action,
  initial,
  today,
  submitLabel = "Save expense",
}: {
  businessId: string;
  currency: string;
  categories: ExpenseFormCategory[];
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial?: ExpenseFormInitial;
  today: string;
  submitLabel?: string;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  const errors = state.fieldErrors ?? {};
  const initialCategoryInList = initial
    ? categories.some((item) => item.name.toLowerCase() === initial.category.toLowerCase())
    : true;
  const [categoryChoice, setCategoryChoice] = useState(
    initial ? (initialCategoryInList ? initial.category : "__custom__") : categories[0]?.name ?? "__custom__",
  );
  const [customCategory, setCustomCategory] = useState(initial && !initialCategoryInList ? initial.category : "");
  const finalCategory = categoryChoice === "__custom__" ? customCategory.trim() : categoryChoice;
  const paidAtDefault = initial?.paidAt ? initial.paidAt.slice(0, 10) : today;

  return (
    <form action={formAction} className="space-y-5" encType="multipart/form-data">
      <input type="hidden" name="businessId" value={businessId} />
      {initial ? <input type="hidden" name="expenseId" value={initial.id} /> : null}
      <input type="hidden" name="category" value={finalCategory} />

      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not save expense">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <h2 className="text-base font-semibold text-navy-900">Expense details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Category" htmlFor="expense-category" error={errors.category}>
            <Select
              id="expense-category"
              value={categoryChoice}
              onChange={(event) => setCategoryChoice(event.target.value)}
            >
              {categories.map((item) => (
                <option key={item.id} value={item.name}>
                  {item.name}
                </option>
              ))}
              <option value="__custom__">Custom category…</option>
            </Select>
          </Field>
          {categoryChoice === "__custom__" ? (
            <Field label="Custom category name" htmlFor="expense-custom-category" error={errors.category}>
              <Input
                id="expense-custom-category"
                value={customCategory}
                onChange={(event) => setCustomCategory(event.target.value)}
                maxLength={80}
                placeholder="e.g. Licences or Packaging"
                required
              />
            </Field>
          ) : (
            <div className="hidden sm:block" />
          )}
          <Field label="Description" htmlFor="expense-description" error={errors.description}>
            <Input
              id="expense-description"
              name="description"
              defaultValue={initial?.description ?? ""}
              maxLength={300}
              placeholder="What was this expense for?"
              required
            />
          </Field>
          <Field label={`Amount (${currency})`} htmlFor="expense-amount" error={errors.amount}>
            <Input
              id="expense-amount"
              name="amount"
              type="number"
              min="0.01"
              step="0.01"
              defaultValue={initial ? String(initial.amount) : ""}
              placeholder="0.00"
              required
            />
          </Field>
          <Field label="Expense date" htmlFor="expense-date" error={errors.paidAt}>
            <Input id="expense-date" name="paidAt" type="date" defaultValue={paidAtDefault} required />
          </Field>
          <Field label="Payment method" htmlFor="expense-method" error={errors.paymentMethod}>
            <Select
              id="expense-method"
              name="paymentMethod"
              defaultValue={initial?.paymentMethod ?? "cash"}
            >
              {PAYMENT_METHODS.map((method) => (
                <option key={method.value} value={method.value}>
                  {method.label}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Reference" htmlFor="expense-reference" error={errors.reference} optional>
            <Input
              id="expense-reference"
              name="reference"
              defaultValue={initial?.reference ?? ""}
              maxLength={120}
              placeholder="Receipt number or transaction reference"
            />
          </Field>
        </div>
        <div className="mt-4">
          <Field label="Notes" htmlFor="expense-notes" error={errors.notes} optional>
            <Textarea
              id="expense-notes"
              name="notes"
              defaultValue={initial?.notes ?? ""}
              maxLength={1000}
              rows={3}
            />
          </Field>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <h2 className="text-base font-semibold text-navy-900">Receipt</h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-500">
          Upload a PNG, JPG, WebP image or PDF up to 2 MB. Receipts are stored privately and served only to authorized
          members of this business.
        </p>
        {initial?.receiptUrl ? (
          <div className="mt-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3">
            <p className="text-xs font-medium text-navy-900">Current receipt</p>
            <a
              href={initial.receiptUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1 inline-block text-xs font-semibold text-brand-700 hover:underline"
            >
              View uploaded receipt
            </a>
            <label className="mt-2 flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" name="removeReceipt" className="h-4 w-4 rounded border-slate-300" />
              Remove current receipt
            </label>
          </div>
        ) : null}
        <div className="mt-3">
          <Field
            label={initial?.receiptUrl ? "Replace receipt" : "Upload receipt"}
            htmlFor="expense-receipt"
            error={errors.receipt}
            optional
          >
            <Input
              id="expense-receipt"
              name="receipt"
              type="file"
              accept="image/png,image/jpeg,image/webp,application/pdf"
              className="h-auto py-2.5"
            />
          </Field>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SubmitButton pendingText="Saving expense…">{submitLabel}</SubmitButton>
        <p className="text-xs text-slate-500">Amounts are recorded in {currency}.</p>
      </div>
    </form>
  );
}
