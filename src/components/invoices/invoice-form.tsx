"use client";

import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { initialFormState, type FormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatAmount } from "@/lib/utils";

export type InvoiceFormProduct = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  description: string | null;
  sellingPrice: number;
  taxRate: number;
  isActive: boolean;
};

export type InvoiceFormCustomer = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  customerReference: string | null;
};

export type InvoiceFormInitial = {
  id: string;
  customerId: string | null;
  issueDate: string;
  dueDate: string;
  status: "draft" | "pending";
  discountTotal: number;
  notes: string | null;
  items: Array<{
    productId: string | null;
    description: string;
    quantity: number;
    unitPrice: number;
    discount: number;
    taxRate: number;
  }>;
};

type Line = {
  key: string;
  productId: string;
  description: string;
  quantity: string;
  unitPrice: string;
  discount: string;
  taxRate: string;
};

function createBlankLine(): Line {
  return {
    key: Math.random().toString(36).slice(2),
    productId: "",
    description: "",
    quantity: "1",
    unitPrice: "0",
    discount: "0",
    taxRate: "0",
  };
}

function initialLines(initial?: InvoiceFormInitial): Line[] {
  if (!initial || initial.items.length === 0) return [createBlankLine()];
  return initial.items.map((item) => ({
    key: Math.random().toString(36).slice(2),
    productId: item.productId ?? "",
    description: item.description,
    quantity: String(item.quantity),
    unitPrice: String(item.unitPrice),
    discount: String(item.discount),
    taxRate: String(item.taxRate),
  }));
}

function toPositive(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function toNonNegative(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
}

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function InvoiceForm({
  businessId,
  currency,
  products,
  customers,
  action,
  initial,
  submitLabel = "Save invoice",
}: {
  businessId: string;
  currency: string;
  products: InvoiceFormProduct[];
  customers: InvoiceFormCustomer[];
  action: (state: FormState, formData: FormData) => Promise<FormState>;
  initial?: InvoiceFormInitial;
  submitLabel?: string;
}) {
  const [state, formAction] = useActionState(action, initialFormState);
  const errors = state.fieldErrors ?? {};
  const [lines, setLines] = useState<Line[]>(() => initialLines(initial));
  const [customerId, setCustomerId] = useState(initial?.customerId ?? "");
  const [issueDate, setIssueDate] = useState(initial?.issueDate ?? "");
  const [dueDate, setDueDate] = useState(initial?.dueDate ?? "");
  const [status, setStatus] = useState<"draft" | "pending">(initial?.status ?? "pending");
  const [discountTotal, setDiscountTotal] = useState(String(initial?.discountTotal ?? 0));
  const [notes, setNotes] = useState(initial?.notes ?? "");

  const productMap = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);

  const calculation = useMemo(() => {
    let subtotal = 0;
    let itemDiscounts = 0;
    let taxTotal = 0;
    const rows = lines.map((line) => {
      const product = productMap.get(line.productId);
      const quantity = toPositive(line.quantity);
      const unitPrice = toNonNegative(line.unitPrice);
      const base = round2(quantity * unitPrice);
      const discount = round2(Math.min(toNonNegative(line.discount), base));
      const taxable = round2(base - discount);
      const taxRate = toNonNegative(line.taxRate);
      const tax = round2((taxable * taxRate) / 100);
      const lineTotal = round2(taxable + tax);
      subtotal = round2(subtotal + base);
      itemDiscounts = round2(itemDiscounts + discount);
      taxTotal = round2(taxTotal + tax);
      return { line, product, quantity, unitPrice, base, discount, taxRate, tax, lineTotal };
    });
    const maxOrderDiscount = round2(Math.max(subtotal - itemDiscounts, 0));
    const orderDiscount = round2(Math.min(toNonNegative(discountTotal), maxOrderDiscount));
    const discount = round2(itemDiscounts + orderDiscount);
    const total = round2(subtotal - discount + taxTotal);
    return { rows, subtotal, itemDiscounts, orderDiscount, discount, taxTotal, total };
  }, [lines, productMap, discountTotal]);

  const itemsPayload = JSON.stringify(
    lines
      .filter((line) => line.productId || line.description.trim())
      .map((line) => ({
        productId: line.productId || undefined,
        description: line.productId ? undefined : line.description.trim(),
        quantity: toPositive(line.quantity),
        unitPrice: toNonNegative(line.unitPrice),
        discount: toNonNegative(line.discount),
        taxRate: toNonNegative(line.taxRate),
      })),
  );

  function updateLine(key: string, patch: Partial<Line>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  function chooseProduct(key: string, value: string) {
    const product = productMap.get(value);
    if (product) {
      updateLine(key, {
        productId: product.id,
        description: product.name,
        unitPrice: String(product.sellingPrice),
        taxRate: String(product.taxRate),
      });
    } else {
      updateLine(key, { productId: "" });
    }
  }

  return (
    <form action={formAction} noValidate className="space-y-5">
      <input type="hidden" name="businessId" value={businessId} />
      {initial ? <input type="hidden" name="invoiceId" value={initial.id} /> : null}
      <input type="hidden" name="items" value={itemsPayload} />

      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not save invoice">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <h2 className="text-base font-semibold text-navy-900">Invoice details</h2>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Customer" htmlFor="invoice-customer" error={errors.customerId} optional>
            <Select
              id="invoice-customer"
              name="customerId"
              value={customerId}
              onChange={(event) => setCustomerId(event.target.value)}
            >
              <option value="">No customer (walk-in)</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                  {customer.phone ? ` · ${customer.phone}` : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Status" htmlFor="invoice-status" error={errors.status}>
            <Select
              id="invoice-status"
              name="status"
              value={status}
              onChange={(event) => setStatus(event.target.value === "draft" ? "draft" : "pending")}
            >
              <option value="pending">Pending</option>
              <option value="draft">Draft</option>
            </Select>
          </Field>
          <Field label="Issue date" htmlFor="invoice-issue-date" error={errors.issueDate}>
            <Input
              id="invoice-issue-date"
              name="issueDate"
              type="date"
              value={issueDate}
              onChange={(event) => setIssueDate(event.target.value)}
              required
            />
          </Field>
          <Field label="Due date" htmlFor="invoice-due-date" error={errors.dueDate}>
            <Input
              id="invoice-due-date"
              name="dueDate"
              type="date"
              value={dueDate}
              onChange={(event) => setDueDate(event.target.value)}
              required
            />
          </Field>
        </div>
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-navy-900">Line items</h2>
            <p className="text-xs text-slate-500">
              Choose a catalog product or add a custom line with your own description, price, and tax.
            </p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLines((current) => [...current, createBlankLine()])}
          >
            <Plus aria-hidden="true" className="h-4 w-4" />
            Add line
          </Button>
        </div>
        {errors.items ? (
          <p role="alert" className="mt-2 text-xs font-medium text-red-600">
            {errors.items}
          </p>
        ) : null}
        {errors["items.0.description"] ? (
          <p role="alert" className="mt-2 text-xs font-medium text-red-600">
            {errors["items.0.description"]}
          </p>
        ) : null}

        <div className="mt-4 space-y-3">
          {calculation.rows.map(({ line, product }) => (
            <div key={line.key} className="rounded-xl border border-slate-200 bg-slate-50/60 p-3">
              <div className="grid gap-3 sm:grid-cols-[minmax(0,2fr)_minmax(0,2fr)_auto] sm:items-end">
                <Field label="Product" htmlFor={`invoice-product-${line.key}`}>
                  <Select
                    id={`invoice-product-${line.key}`}
                    value={line.productId}
                    onChange={(event) => chooseProduct(line.key, event.target.value)}
                  >
                    <option value="">Custom line item</option>
                    {products.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                        {item.sku ? ` · ${item.sku}` : ""}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Description" htmlFor={`invoice-description-${line.key}`}>
                  {line.productId ? (
                    <Input
                      id={`invoice-description-${line.key}`}
                      value={product?.name ?? line.description}
                      readOnly
                      className="bg-slate-100"
                    />
                  ) : (
                    <Input
                      id={`invoice-description-${line.key}`}
                      value={line.description}
                      onChange={(event) => updateLine(line.key, { description: event.target.value })}
                      placeholder="e.g. Delivery fee, consultation…"
                      maxLength={300}
                    />
                  )}
                </Field>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label="Remove line item"
                  disabled={lines.length <= 1}
                  onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                </Button>
              </div>
              <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-5">
                <Field label="Qty" htmlFor={`invoice-qty-${line.key}`}>
                  <Input
                    id={`invoice-qty-${line.key}`}
                    type="number"
                    min="0.001"
                    step="any"
                    value={line.quantity}
                    onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                  />
                </Field>
                <Field label="Unit price" htmlFor={`invoice-price-${line.key}`}>
                  <Input
                    id={`invoice-price-${line.key}`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={line.unitPrice}
                    readOnly={Boolean(line.productId)}
                    className={line.productId ? "bg-slate-100" : undefined}
                    onChange={(event) => updateLine(line.key, { unitPrice: event.target.value })}
                  />
                </Field>
                <Field label="Discount" htmlFor={`invoice-discount-${line.key}`}>
                  <Input
                    id={`invoice-discount-${line.key}`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={line.discount}
                    onChange={(event) => updateLine(line.key, { discount: event.target.value })}
                  />
                </Field>
                <Field label="Tax %" htmlFor={`invoice-tax-${line.key}`}>
                  <Input
                    id={`invoice-tax-${line.key}`}
                    type="number"
                    min="0"
                    max="100"
                    step="0.01"
                    value={line.taxRate}
                    readOnly={Boolean(line.productId)}
                    className={line.productId ? "bg-slate-100" : undefined}
                    onChange={(event) => updateLine(line.key, { taxRate: event.target.value })}
                  />
                </Field>
                <div>
                  <p className="text-sm font-medium text-navy-900">Line total</p>
                  <p className="mt-2.5 text-sm font-semibold text-navy-900">
                    {formatAmount(
                      round2(
                        Math.max(
                          toPositive(line.quantity) * toNonNegative(line.unitPrice) -
                            Math.min(
                              toNonNegative(line.discount),
                              toPositive(line.quantity) * toNonNegative(line.unitPrice),
                            ),
                          0,
                        ) *
                          (1 + toNonNegative(line.taxRate) / 100),
                      ),
                      currency,
                    )}
                  </p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1fr_360px]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <Field label="Notes" htmlFor="invoice-notes" error={errors.notes} optional>
            <Textarea
              id="invoice-notes"
              name="notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={1000}
              placeholder="Payment terms, bank details, or notes for the customer."
            />
          </Field>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <h2 className="text-base font-semibold text-navy-900">Totals</h2>
          <dl className="mt-4 space-y-2 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Subtotal</dt>
              <dd className="font-medium">{formatAmount(calculation.subtotal, currency)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Item discounts</dt>
              <dd className="font-medium">−{formatAmount(calculation.itemDiscounts, currency)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Tax</dt>
              <dd className="font-medium">{formatAmount(calculation.taxTotal, currency)}</dd>
            </div>
            <div className="border-t border-slate-200 pt-2">
              <label htmlFor="invoice-discount-total" className="text-sm font-medium text-navy-900">
                Invoice discount
              </label>
              <Input
                id="invoice-discount-total"
                name="discountTotal"
                type="number"
                min="0"
                step="0.01"
                value={discountTotal}
                onChange={(event) => setDiscountTotal(event.target.value)}
                className="mt-1"
              />
              {errors.discountTotal ? (
                <p role="alert" className="mt-1 text-xs font-medium text-red-600">
                  {errors.discountTotal}
                </p>
              ) : null}
            </div>
            <div className="flex justify-between gap-3 border-t border-slate-200 pt-2 text-base">
              <dt className="font-semibold">Total</dt>
              <dd className="font-semibold">{formatAmount(calculation.total, currency)}</dd>
            </div>
          </dl>
          <SubmitButton className="mt-5 w-full" pendingText="Saving invoice…">
            {submitLabel}
          </SubmitButton>
        </div>
      </div>
    </form>
  );
}
