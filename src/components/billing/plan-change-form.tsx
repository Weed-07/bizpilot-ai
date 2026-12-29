"use client";

import { useActionState, useState } from "react";
import { changePlanAction } from "@/actions/billing";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Select } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { formatMoney } from "@/lib/utils";

export function PlanChangeForm({
  businessId,
  planId,
  planName,
  currency,
  priceMonthly,
  priceYearly,
  trialDays,
  isCurrentPlan,
  currentCycle,
}: {
  businessId: string;
  planId: string;
  planName: string;
  currency: string;
  priceMonthly: number;
  priceYearly: number;
  trialDays: number;
  isCurrentPlan: boolean;
  currentCycle: "monthly" | "yearly";
}) {
  const [state, formAction] = useActionState(changePlanAction, initialFormState);
  const [cycle, setCycle] = useState<"monthly" | "yearly">(currentCycle);
  const price = cycle === "yearly" ? priceYearly : priceMonthly;
  const alreadySelected = isCurrentPlan && cycle === currentCycle;

  return (
    <form action={formAction} className="space-y-2.5">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="planId" value={planId} />

      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Plan not changed">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <label className="block text-xs font-medium text-slate-600">
        <span className="sr-only">Billing cycle for {planName}</span>
        <Select
          name="billingCycle"
          value={cycle}
          onChange={(event) => setCycle(event.target.value === "yearly" ? "yearly" : "monthly")}
          className="h-9 text-xs"
          aria-invalid={state.fieldErrors?.billingCycle ? true : undefined}
        >
          <option value="monthly">Monthly</option>
          <option value="yearly">Yearly</option>
        </Select>
      </label>

      <p className="text-xs text-slate-500">
        {price === 0
          ? "Free plan — no charge."
          : `${formatMoney(price, currency)} per ${cycle === "yearly" ? "year" : "month"}. ${
              trialDays > 0 ? `${trialDays}-day trial on first activation. ` : ""
            }`}
        No live charge is collected in local/dev mode.
      </p>

      <SubmitButton
        variant={isCurrentPlan ? "outline" : "primary"}
        size="sm"
        className="w-full"
        disabled={alreadySelected}
        pendingText="Updating plan…"
      >
        {alreadySelected ? "Current plan" : isCurrentPlan ? "Switch billing cycle" : "Choose plan"}
      </SubmitButton>
    </form>
  );
}
