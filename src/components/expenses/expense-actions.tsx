"use client";

import { useActionState, useState } from "react";
import { Archive, RotateCcw, Trash2 } from "lucide-react";
import { deleteExpenseAction, setExpenseArchivedAction } from "@/actions/expenses";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { SubmitButton } from "@/components/ui/submit-button";

export function ArchiveExpenseForm({
  businessId,
  expenseId,
  archived,
}: {
  businessId: string;
  expenseId: string;
  archived: boolean;
}) {
  const [state, formAction] = useActionState(setExpenseArchivedAction, initialFormState);
  return (
    <form action={formAction} className="space-y-3">
      <input type="hidden" name="businessId" value={businessId} />
      <input type="hidden" name="expenseId" value={expenseId} />
      <input type="hidden" name="archived" value={archived ? "false" : "true"} />
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not update expense">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? <Alert variant="success">{state.message}</Alert> : null}
      <SubmitButton variant="outline" size="sm" pendingText={archived ? "Restoring…" : "Archiving…"}>
        {archived ? (
          <RotateCcw aria-hidden="true" className="h-4 w-4" />
        ) : (
          <Archive aria-hidden="true" className="h-4 w-4" />
        )}
        {archived ? "Restore expense" : "Archive expense"}
      </SubmitButton>
      <p className="text-xs text-slate-500">
        {archived
          ? "Restoring returns this expense to the active list and reports."
          : "Archived expenses stay in history but are excluded from default lists, totals, and reports."}
      </p>
    </form>
  );
}

export function DeleteExpenseForm({
  businessId,
  expenseId,
  description,
}: {
  businessId: string;
  expenseId: string;
  description: string;
}) {
  const [state, formAction] = useActionState(deleteExpenseAction, initialFormState);
  const [confirming, setConfirming] = useState(false);

  return (
    <div className="space-y-3">
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not delete expense">
          {state.message}
        </Alert>
      ) : null}
      {confirming ? (
        <form action={formAction} className="space-y-3">
          <input type="hidden" name="businessId" value={businessId} />
          <input type="hidden" name="expenseId" value={expenseId} />
          <Alert variant="warning" title="Delete this expense permanently?">
            “{description}” and its receipt will be removed. This cannot be undone. Consider archiving instead to keep
            history.
          </Alert>
          <div className="flex flex-wrap gap-2">
            <SubmitButton variant="danger" size="sm" pendingText="Deleting…">
              <Trash2 aria-hidden="true" className="h-4 w-4" />
              Confirm delete
            </SubmitButton>
            <Button type="button" variant="outline" size="sm" onClick={() => setConfirming(false)}>
              Cancel
            </Button>
          </div>
        </form>
      ) : (
        <Button type="button" variant="outline" size="sm" onClick={() => setConfirming(true)}>
          <Trash2 aria-hidden="true" className="h-4 w-4" />
          Delete expense
        </Button>
      )}
    </div>
  );
}
