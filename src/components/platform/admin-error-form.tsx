"use client";

import { useActionState } from "react";
import { adminResolveErrorAction } from "@/actions/admin";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";

export function AdminErrorForm({
  errorId,
  resolved,
}: {
  errorId: string;
  resolved: boolean;
}) {
  const [state, formAction] = useActionState(adminResolveErrorAction, initialFormState);

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="errorId" value={errorId} />
      <input type="hidden" name="resolved" value={resolved ? "false" : "true"} />
      {state.status === "error" && state.message ? (
        <Alert variant="error">{state.message}</Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}
      <SubmitButton variant={resolved ? "outline" : "primary"} size="sm" pendingText="Updating…">
        {resolved ? "Reopen error" : "Mark resolved"}
      </SubmitButton>
    </form>
  );
}
