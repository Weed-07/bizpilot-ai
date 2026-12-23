"use client";

import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { updateSaleAction } from "@/actions/sales";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import type { SaleDetail } from "@/lib/sales/queries";
import { formatAmount, formatQuantity } from "@/lib/utils";
import type { SaleFormCustomer, SaleFormProduct } from "./sale-form";

type EditLine = {
  key: string;
  productId: string;
  quantity: string;
  unitPrice: string;
  discount: string;
};

function makeKey() {
  return Math.random().toString(36).slice(2);
}

function num(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function round2(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function SaleEditForm({
  businessId,
  sale,
  products,
  customers,
  currency,
}: {
  businessId: string;
  sale: SaleDetail;
  products: SaleFormProduct[];
  customers: SaleFormCustomer[];
  currency: string;
}) {
  const [state, formAction] = useActionState(updateSaleAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  const [lines, setLines] = useState<EditLine[]>(() => {
    const initial = sale.items
      .filter((item) => item.productId)
      .map((item) => ({
        key: makeKey(),
        productId: item.productId as string,
        quantity: String(item.quantity),
        unitPrice: String(item.unitPrice),
        discount: String(item.discount),
      }));
    return initial.length > 0
      ? initial
      : [{ key: makeKey(), productId: "", quantity: "1", unitPrice: "0", discount: "0" }];
  });
  const [discountTotal, setDiscountTotal] = useState(
    String(Math.max(0, round2(sale.sale.discountTotal - sale.items.reduce((sum, item) => sum + item.discount, 0)))),
  );
  const [customerId, setCustomerId] = useState(sale.sale.customerId ?? "");
  const [notes, setNotes] = useState(sale.sale.notes ?? "");

  const productMap = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);

  const calculation = useMemo(() => {
    let subtotal = 0;
    let itemDiscounts = 0;
    let taxTotal = 0;
    const itemLines = lines.map((line) => {
      const product = productMap.get(line.productId);
      const qty = num(line.quantity);
      const unitPrice = round2(num(line.unitPrice));
      const taxRate = product?.taxRate ?? 0;
      const base = round2(qty * unitPrice);
      const discount = round2(Math.min(Math.max(num(line.discount), 0), base));
      const taxable = round2(base - discount);
      const tax = round2((taxable * taxRate) / 100);
      const lineTotal = round2(taxable + tax);
      subtotal = round2(subtotal + base);
      itemDiscounts = round2(itemDiscounts + discount);
      taxTotal = round2(taxTotal + tax);
      return { line, product, qty, unitPrice, base, discount, lineTotal };
    });
    const orderDiscount = round2(num(discountTotal));
    const maxOrderDiscount = round2(subtotal - itemDiscounts);
    const discount = round2(itemDiscounts + Math.min(orderDiscount, maxOrderDiscount));
    const total = round2(subtotal - discount + taxTotal);
    return { itemLines, subtotal, discount, taxTotal, total };
  }, [lines, productMap, discountTotal]);

  const itemsPayload = JSON.stringify(
    lines
      .filter((line) => line.productId)
      .map((line) => ({
        productId: line.productId,
        quantity: Number(line.quantity),
        unitPrice: Number(line.unitPrice),
        discount: Number(line.discount) || 0,
      })),
  );

  function updateLine(key: string, patch: Partial<EditLine>) {
    setLines((current) => current.map((line) => (line.key === key ? { ...line, ...patch } : line)));
  }

  return (
    <form action={formAction} noValidate className="space-y-5">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="saleId" value={sale.sale.id} />
      <input type="hidden" name="items" value={itemsPayload} />

      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not update sale">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <div className="space-y-3">
        {errors.items ? (
          <p role="alert" className="text-xs font-medium text-red-600">
            {errors.items}
          </p>
        ) : null}
        {calculation.itemLines.map(({ line, product, qty, base, lineTotal }) => {
          const stockQuantity = product?.quantity ?? 0;
          const insufficient =
            Boolean(product?.trackInventory) && qty > stockQuantity && stockQuantity >= 0;
          return (
            <div
              key={line.key}
              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-[minmax(0,2fr)_6rem_7rem_7rem_auto] sm:items-end"
            >
              <Field label="Product" htmlFor={`edit-product-${line.key}`}>
                <Select
                  id={`edit-product-${line.key}`}
                  value={line.productId}
                  onChange={(event) => {
                    const nextProduct = productMap.get(event.target.value);
                    updateLine(line.key, {
                      productId: event.target.value,
                      unitPrice: nextProduct ? String(nextProduct.sellingPrice) : line.unitPrice,
                    });
                  }}
                >
                  <option value="">Select product…</option>
                  {products.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.trackInventory ? ` · ${formatQuantity(item.quantity)} ${item.unit} in stock` : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Qty" htmlFor={`edit-qty-${line.key}`}>
                <Input
                  id={`edit-qty-${line.key}`}
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={line.quantity}
                  onChange={(event) => updateLine(line.key, { quantity: event.target.value })}
                />
              </Field>
              <Field label="Unit price" htmlFor={`edit-price-${line.key}`}>
                <Input
                  id={`edit-price-${line.key}`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={line.unitPrice}
                  onChange={(event) => updateLine(line.key, { unitPrice: event.target.value })}
                />
              </Field>
              <Field label="Line discount" htmlFor={`edit-discount-${line.key}`}>
                <Input
                  id={`edit-discount-${line.key}`}
                  type="number"
                  min="0"
                  max={base}
                  step="0.01"
                  value={line.discount}
                  onChange={(event) => updateLine(line.key, { discount: event.target.value })}
                />
              </Field>
              <div className="flex items-center justify-between gap-2 sm:flex-col sm:items-end">
                <div className="text-right">
                  <p className="text-[10px] uppercase tracking-wide text-slate-500">Line total</p>
                  <p className="text-sm font-semibold text-navy-900">{formatAmount(lineTotal, currency)}</p>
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
                  Only {formatQuantity(product.quantity)} {product.unit} in stock. Additional stock needed for this edit.
                </p>
              ) : null}
            </div>
          );
        })}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() =>
            setLines((current) => [
              ...current,
              { key: makeKey(), productId: "", quantity: "1", unitPrice: "0", discount: "0" },
            ])
          }
        >
          <Plus aria-hidden="true" className="h-4 w-4" />
          Add line
        </Button>
      </div>

      <div className="grid gap-5 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <Field label="Customer" htmlFor="edit-sale-customer" error={errors.customerId}>
            <Select
              id="edit-sale-customer"
              name="customerId"
              value={customerId}
              onChange={(event) => setCustomerId(event.target.value)}
            >
              <option value="">Walk-in / no customer</option>
              {customers.map((customer) => (
                <option key={customer.id} value={customer.id}>
                  {customer.name}
                  {customer.phone ? ` · ${customer.phone}` : ""}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Discount on order" htmlFor="edit-discount-total" error={errors.discountTotal}>
            <Input
              id="edit-discount-total"
              name="discountTotal"
              type="number"
              min="0"
              step="0.01"
              value={discountTotal}
              onChange={(event) => setDiscountTotal(event.target.value)}
            />
          </Field>
          <Field label="Sale notes" htmlFor="edit-sale-notes" error={errors.notes} optional>
            <Textarea
              id="edit-sale-notes"
              name="notes"
              rows={3}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              maxLength={1000}
            />
          </Field>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-5">
          <h3 className="text-base font-semibold text-navy-900">Updated summary</h3>
          <dl className="mt-4 space-y-2.5 text-sm">
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Subtotal</dt>
              <dd className="font-medium">{formatAmount(calculation.subtotal, currency)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Discounts</dt>
              <dd className="font-medium">−{formatAmount(calculation.discount, currency)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Tax</dt>
              <dd className="font-medium">{formatAmount(calculation.taxTotal, currency)}</dd>
            </div>
            <div className="flex justify-between gap-3 border-t border-slate-200 pt-2.5 text-base">
              <dt className="font-semibold">Total</dt>
              <dd className="font-semibold">{formatAmount(calculation.total, currency)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Payments recorded</dt>
              <dd className="font-medium">{formatAmount(sale.sale.paid, currency)}</dd>
            </div>
            <div className="flex justify-between gap-3">
              <dt className="text-slate-500">Balance</dt>
              <dd className="font-semibold text-amber-700">
                {formatAmount(Math.max(0, calculation.total - sale.sale.paid), currency)}
              </dd>
            </div>
          </dl>
          <p className="mt-3 text-[11px] leading-relaxed text-slate-500">
            Stock movements are adjusted automatically for the quantity difference, and the change is written to the
            append-only audit log.
          </p>
          <div className="mt-4">
            <SubmitButton className="w-full" pendingText="Saving changes…">
              Save sale changes
            </SubmitButton>
          </div>
        </div>
      </div>
    </form>
  );
}
