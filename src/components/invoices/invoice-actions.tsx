"use client";

import { useActionState, useState } from "react";
import { Ban, CheckCircle2, Share2, Wallet } from "lucide-react";
import {
  cancelInvoiceAction,
  issueInvoiceAction,
  recordInvoicePaymentAction,
} from "@/actions/invoices";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { PAYMENT_METHODS } from "@/lib/operations";
import { formatAmount } from "@/lib/utils";

export function IssueInvoiceForm({
  businessId,
  invoiceId,
}: {
  businessId: string;
  invoiceId: string;
}) {
  const [state, formAction] = useActionState(issueInvoiceAction, initialFormState);
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not issue invoice">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}
      <SubmitButton size="sm" pendingText="Issuing…">
        <CheckCircle2 aria-hidden="true" className="h-4 w-4" />
        Mark as pending
      </SubmitButton>
      <p className="text-xs text-slate-500">
        Issuing makes the invoice active so payments can be recorded against its balance.
      </p>
    </form>
  );
}

export function CancelInvoiceForm({
  businessId,
  invoiceId,
  invoiceNumber,
}: {
  businessId: string;
  invoiceId: string;
  invoiceNumber: string;
}) {
  const [state, formAction] = useActionState(cancelInvoiceAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not cancel invoice">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}
      <Field label={`Reason for cancelling ${invoiceNumber}`} htmlFor="invoice-cancel-reason" error={errors.reason} optional>
        <Input
          id="invoice-cancel-reason"
          name="reason"
          maxLength={500}
          placeholder="e.g. Issued in error or customer cancelled"
        />
      </Field>
      <SubmitButton variant="danger" size="sm" pendingText="Cancelling…">
        <Ban aria-hidden="true" className="h-4 w-4" />
        Cancel invoice
      </SubmitButton>
      <p className="text-xs text-slate-500">
        Cancelled invoices stay in history as read-only and keep their invoice number.
      </p>
    </form>
  );
}

export function RecordPaymentForm({
  businessId,
  invoiceId,
  currency,
  balance,
  enabledMethods,
  today,
}: {
  businessId: string;
  invoiceId: string;
  currency: string;
  balance: number;
  enabledMethods: string[];
  today: string;
}) {
  const [state, formAction] = useActionState(recordInvoicePaymentAction, initialFormState);
  const errors = state.fieldErrors ?? {};
  const methods = PAYMENT_METHODS.filter((method) => enabledMethods.includes(method.value));
  const [method, setMethod] = useState<string>(methods[0]?.value ?? "cash");
  const [amount, setAmount] = useState(String(balance.toFixed(2)));

  if (methods.length === 0) {
    return (
      <Alert variant="warning" title="No payment methods enabled">
        Enable at least one payment method in business settings before recording payments.
      </Alert>
    );
  }

  return (
    <form action={formAction} className="space-y-4">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="invoiceId" value={invoiceId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not record payment">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Amount" htmlFor="payment-amount" error={errors.amount} hint={`Outstanding balance: ${formatAmount(balance, currency)}`}>
          <Input
            id="payment-amount"
            name="amount"
            type="number"
            min="0.01"
            max={balance}
            step="0.01"
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            required
          />
        </Field>
        <Field label="Payment date" htmlFor="payment-date" error={errors.paidAt}>
          <Input id="payment-date" name="paidAt" type="date" defaultValue={today} />
        </Field>
        <Field label="Method" htmlFor="payment-method" error={errors.method}>
          <Select
            id="payment-method"
            name="method"
            value={method}
            onChange={(event) => setMethod(event.target.value)}
          >
            {methods.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Reference" htmlFor="payment-reference" error={errors.reference} optional>
          <Input
            id="payment-reference"
            name="reference"
            maxLength={120}
            placeholder="Transaction ID or receipt number"
          />
        </Field>
      </div>
      <Field label="Notes" htmlFor="payment-notes" error={errors.notes} optional>
        <Textarea id="payment-notes" name="notes" maxLength={500} rows={2} />
      </Field>
      <SubmitButton pendingText="Recording payment…">
        <Wallet aria-hidden="true" className="h-4 w-4" />
        Record payment
      </SubmitButton>
      <p className="text-xs leading-relaxed text-slate-500">
        Record a payment only after the money has been received. Provider callbacks are not active; mobile money and card
        entries are manual records.
      </p>
    </form>
  );
}

export function ShareInvoiceButton({ path }: { path: string }) {
  const [message, setMessage] = useState<string | null>(null);

  async function handleShare() {
    const url = `${window.location.origin}${path}`;
    try {
      if (typeof navigator.share === "function") {
        await navigator.share({ title: "Invoice", url });
        setMessage("Shared.");
        return;
      }
      await navigator.clipboard.writeText(url);
      setMessage("Link copied to clipboard.");
    } catch {
      setMessage("Could not share the link. Copy the address from your browser instead.");
    }
  }

  return (
    <span className="inline-flex flex-wrap items-center gap-2">
      <Button type="button" variant="outline" size="sm" onClick={handleShare}>
        <Share2 aria-hidden="true" className="h-4 w-4" />
        Share link
      </Button>
      {message ? (
        <span role="status" className="text-xs text-slate-500">
          {message}
        </span>
      ) : null}
    </span>
  );
}
