"use client";

import { useActionState } from "react";
import { Plus, Save } from "lucide-react";
import {
  createCategoryAction,
  updateCategoryAction,
} from "@/actions/inventory";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import type { CategoryItem } from "@/lib/inventory/queries";

function CategoryEditRow({ businessId, category }: { businessId: string; category: CategoryItem }) {
  const [state, formAction] = useActionState(updateCategoryAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="space-y-3 rounded-xl border border-slate-200 p-4">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="categoryId" value={category.id} />
      {state.status === "error" && state.message ? (
        <Alert variant="error">{state.message}</Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}
      <div className="grid gap-3 sm:grid-cols-[1fr_1.5fr_8rem_auto] sm:items-start">
        <Field label="Name" htmlFor={`cat-name-${category.id}`} error={errors.name}>
          <Input id={`cat-name-${category.id}`} name="name" defaultValue={category.name} maxLength={120} required />
        </Field>
        <Field label="Description" htmlFor={`cat-desc-${category.id}`} error={errors.description} optional>
          <Textarea
            id={`cat-desc-${category.id}`}
            name="description"
            rows={1}
            maxLength={500}
            defaultValue={category.description ?? ""}
            className="min-h-11"
          />
        </Field>
        <Field label="Status" htmlFor={`cat-status-${category.id}`}>
          <Select id={`cat-status-${category.id}`} name="isActive" defaultValue={category.isActive ? "true" : "false"}>
            <option value="true">Active</option>
            <option value="false">Archived</option>
          </Select>
        </Field>
        <div className="flex flex-wrap gap-2 sm:pt-6">
          <SubmitButton size="sm" pendingText="Saving…">
            <Save aria-hidden="true" className="h-4 w-4" />
            Save
          </SubmitButton>
        </div>
      </div>
      <p className="text-xs text-slate-500">
        {category.productCount} active product{category.productCount === 1 ? "" : "s"}
      </p>
    </form>
  );
}

export function CategoryManager({
  businessId,
  categories,
}: {
  businessId: string;
  categories: CategoryItem[];
}) {
  const [state, formAction] = useActionState(createCategoryAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <div className="space-y-5">
      <form action={formAction} className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5 shadow-card">
        <input type="hidden" name="businessId" value={businessId} />
        <h2 className="text-base font-semibold text-navy-900">Add category</h2>
        {state.status === "error" && state.message ? (
          <Alert variant="error">{state.message}</Alert>
        ) : null}
        {state.status === "success" && state.message ? (
          <Alert variant="success">{state.message}</Alert>
        ) : null}
        <div className="grid gap-3 sm:grid-cols-[1fr_1.5fr_auto] sm:items-start">
          <Field label="Name" htmlFor="new-category-name" error={errors.name}>
            <Input id="new-category-name" name="name" maxLength={120} required placeholder="e.g. Beverages" />
          </Field>
          <Field label="Description" htmlFor="new-category-desc" error={errors.description} optional>
            <Input id="new-category-desc" name="description" maxLength={500} />
          </Field>
          <div className="sm:pt-6">
            <SubmitButton size="sm" pendingText="Adding…">
              <Plus aria-hidden="true" className="h-4 w-4" />
              Add category
            </SubmitButton>
          </div>
        </div>
      </form>

      {categories.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 px-4 py-8 text-center text-sm text-slate-500">
          No categories yet. Create categories to group products and improve sales-by-category analytics.
        </p>
      ) : (
        <div className="space-y-3">
          {categories.map((category) => (
            <CategoryEditRow key={category.id} businessId={businessId} category={category} />
          ))}
        </div>
      )}
    </div>
  );
}
