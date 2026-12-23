"use client";

import { useActionState, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { createStockPurchaseAction } from "@/actions/inventory";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/form-field";
import { Input, Select } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import type { InventoryProductOption, SupplierItem } from "@/lib/inventory/queries";
import { formatAmount, formatQuantity } from "@/lib/utils";

type Row = {
  key: string;
  productId: string;
  quantity: string;
  unitCost: string;
};

function newRow(): Row {
  return { key: Math.random().toString(36).slice(2), productId: "", quantity: "1", unitCost: "0" };
}

function num(value: string) {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

export function StockPurchaseForm({
  businessId,
  currency,
  products,
  suppliers,
}: {
  businessId: string;
  currency: string;
  products: InventoryProductOption[];
  suppliers: SupplierItem[];
}) {
  const [state, formAction] = useActionState(createStockPurchaseAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  const [rows, setRows] = useState<Row[]>([newRow()]);
  const productMap = useMemo(() => new Map(products.map((product) => [product.id, product])), [products]);

  const total = rows.reduce((sum, row) => sum + num(row.quantity) * num(row.unitCost), 0);
  const itemsPayload = JSON.stringify(
    rows
      .filter((row) => row.productId)
      .map((row) => ({
        productId: row.productId,
        quantity: Number(row.quantity),
        unitCost: Number(row.unitCost) || 0,
      })),
  );

  function updateRow(key: string, patch: Partial<Row>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  }

  return (
    <form action={formAction} noValidate className="space-y-5">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="items" value={itemsPayload} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not record purchase">
          {state.message}
        </Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Supplier" htmlFor="purchase-supplier" error={errors.supplierId} optional>
          <Select id="purchase-supplier" name="supplierId" defaultValue="">
            <option value="">No supplier / cash purchase</option>
            {suppliers
              .filter((supplier) => supplier.isActive)
              .map((supplier) => (
                <option key={supplier.id} value={supplier.id}>
                  {supplier.name}
                </option>
              ))}
          </Select>
        </Field>
        <Field label="Purchase date" htmlFor="purchase-date" error={errors.purchasedAt} optional>
          <Input id="purchase-date" name="purchasedAt" type="date" defaultValue={new Date().toISOString().slice(0, 10)} />
        </Field>
        <Field label="Reference / invoice number" htmlFor="purchase-ref" error={errors.reference} optional>
          <Input id="purchase-ref" name="reference" maxLength={80} placeholder="e.g. INV-2034" />
        </Field>
        <Field label="Notes" htmlFor="purchase-notes" error={errors.notes} optional>
          <Input id="purchase-notes" name="notes" maxLength={1000} />
        </Field>
      </div>

      <div className="space-y-3 rounded-2xl border border-slate-200 p-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-navy-900">Products purchased</h3>
            <p className="text-xs text-slate-500">
              Adds stock and updates each product&apos;s cost price to the purchase cost.
            </p>
          </div>
          <Button type="button" variant="outline" size="sm" onClick={() => setRows((current) => [...current, newRow()])}>
            <Plus aria-hidden="true" className="h-4 w-4" />
            Add line
          </Button>
        </div>
        {errors.items ? (
          <p role="alert" className="text-xs font-medium text-red-600">
            {errors.items}
          </p>
        ) : null}
        {rows.map((row, index) => {
          const product = productMap.get(row.productId);
          return (
            <div
              key={row.key}
              className="grid gap-3 rounded-xl border border-slate-200 bg-slate-50/60 p-3 sm:grid-cols-[minmax(0,2fr)_7rem_8rem_7rem_auto] sm:items-end"
            >
              <Field label="Product" htmlFor={`purchase-product-${row.key}`}>
                <Select
                  id={`purchase-product-${row.key}`}
                  value={row.productId}
                  onChange={(event) => {
                    const next = productMap.get(event.target.value);
                    updateRow(row.key, {
                      productId: event.target.value,
                      unitCost: next ? String(next.costPrice) : row.unitCost,
                    });
                  }}
                >
                  <option value="">Select product…</option>
                  {products.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                      {item.sku ? ` (${item.sku})` : ""} · {formatQuantity(item.quantity)} {item.unit} in stock
                    </option>
                  ))}
                </Select>
              </Field>
              <Field label="Quantity" htmlFor={`purchase-qty-${row.key}`}>
                <Input
                  id={`purchase-qty-${row.key}`}
                  type="number"
                  min="0.001"
                  step="0.001"
                  value={row.quantity}
                  onChange={(event) => updateRow(row.key, { quantity: event.target.value })}
                />
              </Field>
              <Field label="Unit cost" htmlFor={`purchase-cost-${row.key}`}>
                <Input
                  id={`purchase-cost-${row.key}`}
                  type="number"
                  min="0"
                  step="0.01"
                  value={row.unitCost}
                  onChange={(event) => updateRow(row.key, { unitCost: event.target.value })}
                />
              </Field>
              <div className="text-right">
                <p className="text-[10px] uppercase tracking-wide text-slate-500">Line total</p>
                <p className="text-sm font-semibold text-navy-900">
                  {formatAmount(num(row.quantity) * num(row.unitCost), currency)}
                </p>
              </div>
              <div className="flex justify-end">
                {rows.length > 1 ? (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={`Remove line ${index + 1}`}
                    onClick={() => setRows((current) => current.filter((item) => item.key !== row.key))}
                  >
                    <Trash2 aria-hidden="true" className="h-4 w-4 text-slate-500" />
                  </Button>
                ) : null}
              </div>
              {product ? (
                <p className="text-[11px] text-slate-500 sm:col-span-5">
                  Current stock: {formatQuantity(product.quantity)} {product.unit}
                </p>
              ) : null}
            </div>
          );
        })}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-slate-500">Purchase total</p>
          <p className="text-xl font-semibold text-navy-900">{formatAmount(total, currency)}</p>
        </div>
        <SubmitButton pendingText="Recording purchase…">Record stock purchase</SubmitButton>
      </div>
    </form>
  );
}
