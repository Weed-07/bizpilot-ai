"use client";

import { useActionState } from "react";
import { acceptInvitationAction } from "@/actions/team";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";

export function AcceptInvitationButton({ invitationId }: { invitationId: string }) {
  const [state, formAction] = useActionState(acceptInvitationAction, initialFormState);

  return (
    <form action={formAction} className="space-y-2">
      <input type="hidden" name="invitationId" value={invitationId} />
      {state.status === "error" && state.message ? (
        <Alert variant="error">{state.message}</Alert>
      ) : null}
      <SubmitButton size="sm" pendingText="Accepting…">
        Accept invitation
      </SubmitButton>
    </form>
  );
}
