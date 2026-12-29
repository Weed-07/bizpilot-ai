"use client";

import { useActionState } from "react";
import { savePlanAction } from "@/actions/admin";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";

export type AdminPlanFormValues = {
  id: string;
  code: string;
  name: string;
  description: string;
  priceMonthly: number;
  priceYearly: number;
  currency: string;
  trialDays: number;
  limits: Record<string, unknown>;
  features: Record<string, unknown>;
  isActive: boolean;
  sortOrder: number;
};

const DEFAULT_LIMITS = {
  max_users: 2,
  max_products: 50,
  max_ai_messages_per_month: 20,
};

const DEFAULT_FEATURES = {
  basic_sales: true,
  basic_inventory: true,
  customers: true,
  basic_reporting: true,
  limited_ai: true,
  advanced_analytics: false,
  ai_assistant: false,
  invoices: false,
  expenses: false,
  advanced_inventory_reports: false,
  advanced_ai: false,
  multiple_staff_accounts: false,
  advanced_reporting: false,
  priority_support: false,
  automation: false,
};

export function AdminPlanForm({ plan }: { plan?: AdminPlanFormValues }) {
  const [state, formAction] = useActionState(savePlanAction, initialFormState);
  const prefix = plan ? `plan-${plan.id}` : "plan-new";

  return (
    <form action={formAction} noValidate className="space-y-4">
      <input type="hidden" name="planId" value={plan?.id ?? ""} />

      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Plan not saved">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Plan name" htmlFor={`${prefix}-name`} error={state.fieldErrors?.name}>
          <Input
            id={`${prefix}-name`}
            name="name"
            defaultValue={plan?.name ?? ""}
            placeholder="Business"
            aria-invalid={state.fieldErrors?.name ? true : undefined}
          />
        </Field>
        <Field
          label="Plan code"
          htmlFor={`${prefix}-code`}
          error={state.fieldErrors?.code}
          hint="Lowercase letters, numbers, and underscores."
        >
          <Input
            id={`${prefix}-code`}
            name="code"
            defaultValue={plan?.code ?? ""}
            placeholder="business"
            aria-invalid={state.fieldErrors?.code ? true : undefined}
          />
        </Field>
      </div>

      <Field label="Description" htmlFor={`${prefix}-description`} error={state.fieldErrors?.description}>
        <Textarea
          id={`${prefix}-description`}
          name="description"
          rows={2}
          maxLength={500}
          defaultValue={plan?.description ?? ""}
        />
      </Field>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Field label="Monthly price" htmlFor={`${prefix}-price-monthly`} error={state.fieldErrors?.priceMonthly}>
          <Input
            id={`${prefix}-price-monthly`}
            name="priceMonthly"
            type="number"
            min="0"
            step="0.01"
            defaultValue={plan?.priceMonthly ?? 0}
          />
        </Field>
        <Field label="Yearly price" htmlFor={`${prefix}-price-yearly`} error={state.fieldErrors?.priceYearly}>
          <Input
            id={`${prefix}-price-yearly`}
            name="priceYearly"
            type="number"
            min="0"
            step="0.01"
            defaultValue={plan?.priceYearly ?? 0}
          />
        </Field>
        <Field label="Currency" htmlFor={`${prefix}-currency`} error={state.fieldErrors?.currency}>
          <Input
            id={`${prefix}-currency`}
            name="currency"
            maxLength={3}
            defaultValue={plan?.currency ?? "USD"}
            className="uppercase"
          />
        </Field>
        <Field label="Trial days" htmlFor={`${prefix}-trial-days`} error={state.fieldErrors?.trialDays}>
          <Input
            id={`${prefix}-trial-days`}
            name="trialDays"
            type="number"
            min="0"
            max="365"
            step="1"
            defaultValue={plan?.trialDays ?? 0}
          />
        </Field>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Sort order" htmlFor={`${prefix}-sort-order`} error={state.fieldErrors?.sortOrder}>
          <Input
            id={`${prefix}-sort-order`}
            name="sortOrder"
            type="number"
            min="0"
            step="1"
            defaultValue={plan?.sortOrder ?? 100}
          />
        </Field>
        <Field label="Visibility" htmlFor={`${prefix}-is-active`} error={state.fieldErrors?.isActive}>
          <Select
            id={`${prefix}-is-active`}
            name="isActive"
            defaultValue={plan ? (plan.isActive ? "true" : "false") : "true"}
          >
            <option value="true">Active — available to businesses</option>
            <option value="false">Inactive — hidden from plan selection</option>
          </Select>
        </Field>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Field
          label="Limits (JSON)"
          htmlFor={`${prefix}-limits`}
          error={state.fieldErrors?.limits}
          hint='Object of non-negative numbers. Recognized keys: max_users, max_products, max_ai_messages_per_month.'
        >
          <Textarea
            id={`${prefix}-limits`}
            name="limits"
            rows={6}
            defaultValue={JSON.stringify(plan?.limits ?? DEFAULT_LIMITS, null, 2)}
            className="font-mono text-xs"
            aria-invalid={state.fieldErrors?.limits ? true : undefined}
          />
        </Field>
        <Field
          label="Features (JSON)"
          htmlFor={`${prefix}-features`}
          error={state.fieldErrors?.features}
          hint='Object of boolean flags. Recognized keys include invoices, expenses, advanced_analytics, ai_assistant, advanced_ai, multiple_staff_accounts, advanced_inventory_reports, priority_support, automation.'
        >
          <Textarea
            id={`${prefix}-features`}
            name="features"
            rows={6}
            defaultValue={JSON.stringify(plan?.features ?? DEFAULT_FEATURES, null, 2)}
            className="font-mono text-xs"
            aria-invalid={state.fieldErrors?.features ? true : undefined}
          />
        </Field>
      </div>

      <SubmitButton pendingText="Saving plan…">{plan ? "Save plan changes" : "Create plan"}</SubmitButton>
    </form>
  );
}
