"use client";

import { useActionState } from "react";
import { Plus, Save } from "lucide-react";
import { createSupplierAction, updateSupplierAction } from "@/actions/inventory";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import type { SupplierItem } from "@/lib/inventory/queries";

function SupplierEditCard({ businessId, supplier }: { businessId: string; supplier: SupplierItem }) {
  const [state, formAction] = useActionState(updateSupplierAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="supplierId" value={supplier.id} />
      {state.status === "error" && state.message ? <Alert variant="error">{state.message}</Alert> : null}
      {state.status === "success" && state.message ? <Alert variant="success">{state.message}</Alert> : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-navy-900">{supplier.name}</h2>
        <span className="text-xs text-slate-500">
          {supplier.purchaseCount} purchase{supplier.purchaseCount === 1 ? "" : "s"}
          {" · "}
          <span className={supplier.isActive ? "font-semibold text-emerald-700" : "font-semibold text-slate-500"}>
            {supplier.isActive ? "Active" : "Archived"}
          </span>
        </span>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Supplier name" htmlFor={`sup-name-${supplier.id}`} error={errors.name}>
          <Input id={`sup-name-${supplier.id}`} name="name" defaultValue={supplier.name} maxLength={160} required />
        </Field>
        <Field label="Contact person" htmlFor={`sup-contact-${supplier.id}`} error={errors.contactName} optional>
          <Input id={`sup-contact-${supplier.id}`} name="contactName" defaultValue={supplier.contactName ?? ""} maxLength={160} />
        </Field>
        <Field label="Phone" htmlFor={`sup-phone-${supplier.id}`} error={errors.phone} optional>
          <Input id={`sup-phone-${supplier.id}`} name="phone" type="tel" defaultValue={supplier.phone ?? ""} maxLength={32} />
        </Field>
        <Field label="Email" htmlFor={`sup-email-${supplier.id}`} error={errors.email} optional>
          <Input id={`sup-email-${supplier.id}`} name="email" type="email" defaultValue={supplier.email ?? ""} maxLength={320} />
        </Field>
        <Field label="Address" htmlFor={`sup-address-${supplier.id}`} error={errors.address} optional className="sm:col-span-2">
          <Input id={`sup-address-${supplier.id}`} name="address" defaultValue={supplier.address ?? ""} maxLength={500} />
        </Field>
        <Field label="Notes" htmlFor={`sup-notes-${supplier.id}`} error={errors.notes} optional className="sm:col-span-2">
          <Textarea id={`sup-notes-${supplier.id}`} name="notes" rows={2} maxLength={1000} defaultValue={supplier.notes ?? ""} />
        </Field>
        <Field label="Status" htmlFor={`sup-status-${supplier.id}`}>
          <Select id={`sup-status-${supplier.id}`} name="isActive" defaultValue={supplier.isActive ? "true" : "false"}>
            <option value="true">Active</option>
            <option value="false">Archived</option>
          </Select>
        </Field>
      </div>
      <div className="flex flex-wrap items-center justify-end gap-3">
        <SubmitButton size="sm" pendingText="Saving…">
          <Save aria-hidden="true" className="h-4 w-4" />
          Save supplier
        </SubmitButton>
      </div>
    </form>
  );
}

export function SupplierManager({
  businessId,
  suppliers,
}: {
  businessId: string;
  suppliers: SupplierItem[];
}) {
  const [state, formAction] = useActionState(createSupplierAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <div className="space-y-5">
      <form action={formAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <input type="hidden" name="businessId" value={businessId} />
        <h2 className="text-base font-semibold text-navy-900">Add supplier</h2>
        {state.status === "error" && state.message ? <Alert variant="error">{state.message}</Alert> : null}
        {state.status === "success" && state.message ? <Alert variant="success">{state.message}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Supplier name" htmlFor="new-sup-name" error={errors.name}>
            <Input id="new-sup-name" name="name" maxLength={160} required placeholder="e.g. Kigali Wholesale Ltd" />
          </Field>
          <Field label="Contact person" htmlFor="new-sup-contact" error={errors.contactName} optional>
            <Input id="new-sup-contact" name="contactName" maxLength={160} />
          </Field>
          <Field label="Phone" htmlFor="new-sup-phone" error={errors.phone} optional>
            <Input id="new-sup-phone" name="phone" type="tel" maxLength={32} />
          </Field>
          <Field label="Email" htmlFor="new-sup-email" error={errors.email} optional>
            <Input id="new-sup-email" name="email" type="email" maxLength={320} />
          </Field>
          <Field label="Address" htmlFor="new-sup-address" error={errors.address} optional className="sm:col-span-2">
            <Input id="new-sup-address" name="address" maxLength={500} />
          </Field>
        </div>
        <div>
          <SubmitButton size="sm" pendingText="Adding…">
            <Plus aria-hidden="true" className="h-4 w-4" />
            Add supplier
          </SubmitButton>
        </div>
      </form>

      {suppliers.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
          No suppliers yet. Add a supplier to link stock purchases to where your inventory came from.
        </p>
      ) : (
        <div className="space-y-4">
          {suppliers.map((supplier) => (
            <SupplierEditCard key={supplier.id} businessId={businessId} supplier={supplier} />
          ))}
        </div>
      )}
    </div>
  );
}
