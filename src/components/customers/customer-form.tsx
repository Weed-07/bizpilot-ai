"use client";

import { useActionState } from "react";
import { createCustomerAction, updateCustomerAction } from "@/actions/customers";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { COUNTRIES } from "@/lib/constants";
import type { CustomerListItem } from "@/lib/customers/queries";

export function CustomerForm({
  businessId,
  customer,
}: {
  businessId: string;
  customer?: CustomerListItem;
}) {
  const isEdit = Boolean(customer);
  const [state, formAction] = useActionState(
    isEdit ? updateCustomerAction : createCustomerAction,
    initialFormState,
  );
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} noValidate className="space-y-5">
      <input type="hidden" name="businessId" value={businessId} />
      {customer ? <input type="hidden" name="customerId" value={customer.id} /> : null}

      {state.status === "error" && state.message ? (
        <Alert variant="error" title={isEdit ? "Could not update customer" : "Could not add customer"}>
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Full name" htmlFor="customer-name" error={errors.name}>
          <Input
            id="customer-name"
            name="name"
            defaultValue={customer?.name ?? ""}
            maxLength={160}
            required
            placeholder="e.g. Aline Uwase"
          />
        </Field>
        <Field
          label="Customer reference"
          htmlFor="customer-reference"
          error={errors.customerReference}
          optional
          hint="Your internal code, e.g. CUST-0042."
        >
          <Input
            id="customer-reference"
            name="customerReference"
            defaultValue={customer?.customerReference ?? ""}
            maxLength={60}
          />
        </Field>

        <Field label="Phone" htmlFor="customer-phone" error={errors.phone} optional>
          <Input
            id="customer-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            defaultValue={customer?.phone ?? ""}
            maxLength={32}
            placeholder="+250 7xx xxx xxx"
          />
        </Field>
        <Field label="Email" htmlFor="customer-email" error={errors.email} optional>
          <Input
            id="customer-email"
            name="email"
            type="email"
            autoComplete="email"
            defaultValue={customer?.email ?? ""}
            maxLength={320}
          />
        </Field>

        <Field label="Address" htmlFor="customer-address" error={errors.address} optional className="sm:col-span-2">
          <Input
            id="customer-address"
            name="address"
            autoComplete="street-address"
            defaultValue={customer?.address ?? ""}
            maxLength={500}
          />
        </Field>

        <Field label="City" htmlFor="customer-city" error={errors.city} optional>
          <Input id="customer-city" name="city" defaultValue={customer?.city ?? ""} maxLength={120} />
        </Field>
        <Field label="Country" htmlFor="customer-country" error={errors.country} optional>
          <Select id="customer-country" name="country" defaultValue={customer?.country ?? ""}>
            <option value="">Select country…</option>
            {COUNTRIES.map((country) => (
              <option key={country.code} value={country.code}>
                {country.name}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Notes" htmlFor="customer-notes" error={errors.notes} optional className="sm:col-span-2">
          <Textarea
            id="customer-notes"
            name="notes"
            rows={3}
            maxLength={2000}
            defaultValue={customer?.notes ?? ""}
            placeholder="Preferences, delivery instructions, or other helpful context…"
          />
        </Field>
      </div>

      {isEdit ? (
        <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3 text-sm font-medium text-navy-900">
          <input
            type="checkbox"
            name="isActive"
            defaultChecked={customer?.isActive ?? true}
            className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
          />
          Active customer profile
        </label>
      ) : null}

      <div className="flex justify-end">
        <SubmitButton pendingText={isEdit ? "Saving…" : "Adding customer…"}>
          {isEdit ? "Save customer" : "Add customer"}
        </SubmitButton>
      </div>
    </form>
  );
}
