"use client";

import { useActionState, useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { createSaleAction } from "@/actions/sales";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { PAYMENT_METHODS } from "@/lib/operations";
import { formatAmount, formatQuantity } from "@/lib/utils";

export type SaleFormProduct = {
  id: string;
  name: string;
  sku: string | null;
  unit: string;
  sellingPrice: number;
  taxRate: number;
  quantity: number;
  trackInventory: boolean;
  isActive: boolean;
};

export type SaleFormCustomer = {
  id: string;
  name: string;
  phone: string | null;
  customerReference: string | null;
};

type Line = {
  key: string;
  productId: string;
  quantity: string;
  discount: string;
};

function createLine(): Line {
  return {
    key: Math.random().toString(36).slice(2),
    productId: "",
    quantity: "1",
    discount: "0",
  };
}

function toNumber(value: string): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function SaleForm({
  businessId,
  currency,
  products,
  customers,
  enabledPaymentMethods,
}: {
  businessId: string;
  currency: string;
  products: SaleFormProduct[];
  customers: SaleFormCustomer[];
  enabledPaymentMethods: string[];
}) {
  const [state, formAction] = useActionState(createSaleAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  const [lines, setLines] = useState<Line[]>([createLine()]);
  const [discountTotal, setDiscountTotal] = useState("0");
  const [paidAmount, setPaidAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState("");
  const [paymentReference, setPaymentReference] = useState("");
  const [customerId, setCustomerId] = useState("");
  const [notes, setNotes] = useState("");
  const [idempotencyKey, setIdempotencyKey] = useState("");

  useEffect(() => {
    setIdempotencyKey(crypto.randomUUID());
  }, []);

  const productMap = useMemo(() => new Map(products.map((p) => [p.id, p])), [products]);
  const availableMethods = PAYMENT_METHODS.filter((method) => enabledPaymentMethods.includes(method.value));

  const calculation = useMemo(() => {
    let subtotal = 0;
    let itemDiscounts = 0;
    let taxTotal = 0;
    const itemLines = lines.map((line) => {
      const product = productMap.get(line.productId);
      const qty = toNumber(line.quantity);
      const unitPrice = product?.sellingPrice ?? 0;
      const taxRate = product?.taxRate ?? 0;
      const base = round2(qty * unitPrice);
      const discount = round2(Math.min(Math.max(toNumber(line.discount), 0), base));
      const taxable = round2(base - discount);
      const tax = round2((taxable * taxRate) / 100);
      const lineTotal = round2(taxable + tax);
      subtotal = round2(subtotal + base);
      itemDiscounts = round2(itemDiscounts + discount);
      taxTotal = round2(taxTotal + tax);
      return { line, product, qty, unitPrice, taxRate, base, discount, tax, lineTotal };
    });
    const orderDiscount = round2(toNumber(discountTotal));
    const maxOrderDiscount = round2(subtotal - itemDiscounts);
    const discount = round2(itemDiscounts + Math.min(orderDiscount, maxOrderDiscount));
    const total = round2(subtotal - discount + taxTotal);
    const paid = round2(toNumber(paidAmount));
    const balance = round2(Math.max(total - paid, 0));
    return { itemLines, subtotal, itemDiscounts, orderDiscount, discount, taxTotal, total, paid, balance };
  }, [lines, productMap, discountTotal, paidAmount]);

  const itemsPayload = JSON.stringify(
    lines
      .filter((line) => line.productId)
      .map((line) => ({
        productId: line.productId,
        quantity: Number(line.quantity),
        discount: Number(line.discount) || 0,
      })),
  );

  function updateLine(key: string, patch: Partial<Line>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  return (
    <form action={formAction} noValidate className="space-y-5">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="items" value={itemsPayload} />
      <input type="hidden" name="idempotencyKey" value={idempotencyKey} />

      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not record sale">
          {state.message}
        </Alert>
      ) : null}

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-navy-900">Products</h2>
            <p className="text-xs text-slate-500">Add one or more products. Prices and tax come from your catalog.</p>
          </div>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setLines((current) => [...current, createLine()])}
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

        <div className="mt-4 space-y-3">
          {calculation.itemLines.map(({ line, product, qty, unitPrice, taxRate, lineTotal }) => {
            const insufficient = Boolean(
              product?.trackInventory && qty > product.quantity && product.quantity >= 0,
            );
            return (
              <div
                key={line.key}
                className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-[minmax(0,2fr)_6rem_7rem_7rem_auto] sm:items-end"
              >
                <Field label="Product" htmlFor={`sale-product-${line.key}`}>
                  <Select
                    id={`sale-product-${line.key}`}
                    value={line.productId}
                    onChange={(event) => updateLine(line.key, { productId: event.target.value })}
                  >
                    <option value="">Select product…</option>
                    {products.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.name}
                        {item.sku ? ` (${item.sku})` : ""}
                        {item.trackInventory ? ` · ${formatQuantity(item.quantity)} ${item.unit} in stock` : ""}
                      </option>
                    ))}
                  </Select>
                </Field>
                <Field label="Qty" htmlFor={`sale-qty-${line.key}`}>
                  <Input
                    id={`sale-qty-${line.key}`}
                    type="number"
                    min="0.001"
                    step="0.001"
                    value={line.quantity}
                    onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                  />
                </Field>
                <Field label="Unit price" htmlFor={`sale-price-${line.key}`}>
                  <Input
                    id={`sale-price-${line.key}`}
                    value={formatAmount(unitPrice, currency)}
                    readOnly
                    disabled
                    className="h-11 bg-white text-xs"
                  />
                </Field>
                <Field label="Line discount" htmlFor={`sale-discount-${line.key}`}>
                  <Input
                    id={`sale-discount-${line.key}`}
                    type="number"
                    min="0"
                    step="0.01"
                    value={line.discount}
                    onChange={(event) => updateLine(line.key, { discount: event.target.value })}
                  />
                </Field>
                <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-end">
                  <div className="text-right">
                    <p className="text-[10px] uppercase tracking-wide text-slate-500">Line total</p>
                    <p className="text-sm font-semibold text-navy-900">{formatAmount(lineTotal, currency)}</p>
                    {product && product.taxRate > 0 ? (
                      <p className="text-[10px] text-slate-500">tax {taxRate}%</p>
                    ) : null}
                  </div>
                  {lines.length > 1 ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Remove line"
                      onClick={() => setLines((current) => current.filter((item) => item.key !== line.key))}
                    >
                      <Trash2 aria-hidden="true" className="h-4 w-4 text-slate-500" />
                    </Button>
                  ) : null}
                </div>
                {insufficient && product ? (
                  <p className="text-xs font-medium text-amber-700 sm:col-span-5">
                    Only {formatQuantity(product.quantity)} {product.unit} of {product.name} in stock.
                  </p>
                ) : null}
              </div>
            );
          })}
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <h2 className="text-base font-semibold text-navy-900">Customer &amp; payment</h2>
          <div className="mt-4 space-y-4">
            <Field
              label="Customer"
              htmlFor="sale-customer"
              error={errors.customerId}
              hint="Required for unpaid or partially paid sales."
            >
              <Select
                id="sale-customer"
                name="customerId"
                value={customerId}
                onChange={(event) => setCustomerId(event.target.value)}
              >
                <option value="">Walk-in / no customer</option>
                {customers.map((customer) => (
                  <option key={customer.id} value={customer.id}>
                    {customer.name}
                    {customer.phone ? ` · ${customer.phone}` : ""}
                    {customer.customerReference ? ` · ${customer.customerReference}` : ""}
                  </option>
                ))}
              </Select>
            </Field>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Discount on order" htmlFor="sale-discount-total" error={errors.discountTotal}>
                <Input
                  id="sale-discount-total"
                  name="discountTotal"
                  type="number"
                  min="0"
                  step="0.01"
                  value={discountTotal}
                  onChange={(event) => setDiscountTotal(event.target.value)}
                />
              </Field>
              <Field
                label="Amount paid now"
                htmlFor="sale-paid"
                error={errors.paidAmount}
                hint="Type an amount, or pay the full total below."
              >
                <div className="flex gap-2">
                  <Input
                    id="sale-paid"
                    name="paidAmount"
                    type="number"
                    min="0"
                    step="0.01"
                    value={paidAmount}
                    onChange={(event) => setPaidAmount(event.target.value)}
                    placeholder={calculation.total.toFixed(2)}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-11 shrink-0"
                    onClick={() => setPaidAmount(calculation.total.toFixed(2))}
                  >
                    Pay full
                  </Button>
                </div>
              </Field>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <Field label="Payment method" htmlFor="sale-method" error={errors.paymentMethod}>
                <Select
                  id="sale-method"
                  name="paymentMethod"
                  value={paymentMethod}
                  onChange={(event) => setPaymentMethod(event.target.value)}
                >
                  <option value="">Select method…</option>
                  {availableMethods.map((method) => (
                    <option key={method.value} value={method.value}>
                      {method.label}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Payment reference" htmlFor="sale-payment-ref" error={errors.paymentReference} optional>
                <Input
                  id="sale-payment-ref"
                  name="paymentReference"
                  value={paymentReference}
                  onChange={(event) => setPaymentReference(event.target.value)}
                  maxLength={120}
                />
              </Field>
            </div>

            <Field label="Sale notes" htmlFor="sale-notes" error={errors.notes} optional>
              <Textarea
                id="sale-notes"
                name="notes"
                rows={2}
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                maxLength={1000}
              />
            </Field>
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
          <h2 className="text-base font-semibold text-navy-900">Summary</h2>
          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500">Subtotal</dt>
              <dd className="font-medium text-navy-900">{formatAmount(calculation.subtotal, currency)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500">Discounts</dt>
              <dd className="font-medium text-navy-900">−{formatAmount(calculation.discount, currency)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500">Tax</dt>
              <dd className="font-medium text-navy-900">{formatAmount(calculation.taxTotal, currency)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3 border-t border-slate-200 pt-2.5 text-base">
              <dt className="font-semibold text-navy-900">Total</dt>
              <dd className="font-semibold text-navy-900">{formatAmount(calculation.total, currency)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500">Paid now</dt>
              <dd className="font-medium text-navy-900">{formatAmount(calculation.paid, currency)}</dd>
            </div>
            <div className="flex items-center justify-between gap-3">
              <dt className="text-slate-500">Balance due</dt>
              <dd className="font-semibold text-amber-700">{formatAmount(calculation.balance, currency)}</dd>
            </div>
          </dl>
          <div className="mt-5">
            <SubmitButton className="w-full" pendingText="Recording sale…" disabled={!idempotencyKey}>
              Complete sale
            </SubmitButton>
            <p className="mt-2 text-center text-[11px] text-slate-500">
              Submitting twice with the same form will not create a duplicate sale.
            </p>
          </div>
        </div>
      </div>
    </form>
  );
}
