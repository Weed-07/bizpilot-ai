"use client";

import { useActionState, useState } from "react";
import { SlidersHorizontal } from "lucide-react";
import { adjustStockAction } from "@/actions/inventory";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Select } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

export function StockAdjustForm({
  businessId,
  productId,
  productName,
  unit,
  disabled,
}: {
  businessId: string;
  productId: string;
  productName: string;
  unit: string;
  disabled: boolean;
}) {
  const [state, formAction] = useActionState(adjustStockAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  const [movementType, setMovementType] = useState("adjustment");

  if (disabled) {
    return (
      <Alert variant="info">
        This product does not track inventory. Enable inventory tracking in the product form to adjust stock.
      </Alert>
    );
  }

  return (
    <form action={formAction} noValidate className="space-y-4">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="productId" value={productId} />
      {state.status === "error" && state.message ? <Alert variant="error">{state.message}</Alert> : null}
      {state.status === "success" && state.message ? <Alert variant="success">{state.message}</Alert> : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Movement type" htmlFor="adj-type" error={errors.movementType}>
          <Select
            id="adj-type"
            name="movementType"
            value={movementType}
            onChange={(event) => setMovementType(event.target.value)}
          >
            <option value="adjustment">Adjustment (count correction / damage)</option>
            <option value="return">Customer return</option>
            <option value="transfer_in">Transfer in</option>
            <option value="transfer_out">Transfer out</option>
          </Select>
        </Field>
        <Field label="Direction" htmlFor="adj-direction" error={errors.direction}>
          <Select
            id="adj-direction"
            name="direction"
            defaultValue="in"
            key={movementType}
          >
            <option value="in">Increase stock (+)</option>
            <option value="out">Decrease stock (−)</option>
          </Select>
        </Field>
        <Field label={`Quantity (${unit})`} htmlFor="adj-qty" error={errors.quantity}>
          <Input id="adj-qty" name="quantity" type="number" min="0.001" step="0.001" required />
        </Field>
        <Field label="Reason" htmlFor="adj-reason" error={errors.reason}>
          <Input id="adj-reason" name="reason" maxLength={300} required placeholder="e.g. Stock count, damaged item" />
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-xs text-slate-500">
          Adjusts stock for {productName} and appends a movement entry. Stock cannot go below zero.
        </p>
        <SubmitButton size="sm" pendingText="Adjusting…">
          <SlidersHorizontal aria-hidden="true" className="h-4 w-4" />
          Apply stock adjustment
        </SubmitButton>
      </div>
    </form>
  );
}
