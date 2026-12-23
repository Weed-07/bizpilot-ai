"use client";

import { useActionState } from "react";
import { Archive, RotateCcw, Trash2 } from "lucide-react";
import {
  deleteProductAction,
  toggleProductActiveAction,
} from "@/actions/inventory";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { SubmitButton } from "@/components/ui/submit-button";

export function ProductArchiveToggle({
  businessId,
  productId,
  isActive,
}: {
  businessId: string;
  productId: string;
  isActive: boolean;
}) {
  const [state, formAction] = useActionState(toggleProductActiveAction, initialFormState);
  return (
    <div className="space-y-2">
      {state.status === "error" && state.message ? <Alert variant="error">{state.message}</Alert> : null}
      {state.status === "success" && state.message ? <Alert variant="success">{state.message}</Alert> : null}
      <form action={formAction}>
        <input type="hidden" name="businessId" value={businessId} />
        <input type="hidden" name="id" value={productId} />
        <input type="hidden" name="active" value={isActive ? "false" : "true"} />
        <SubmitButton variant="outline" size="sm" pendingText="Updating…">
          {isActive ? (
            <>
              <Archive aria-hidden="true" className="h-4 w-4" />
              Archive product
            </>
          ) : (
            <>
              <RotateCcw aria-hidden="true" className="h-4 w-4" />
              Restore product
            </>
          )}
        </SubmitButton>
      </form>
    </div>
  );
}

export function ProductDeleteForm({
  businessId,
  productId,
  productName,
}: {
  businessId: string;
  productId: string;
  productName: string;
}) {
  const [state, formAction] = useActionState(deleteProductAction, initialFormState);
  return (
    <div className="space-y-2">
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not delete product">
          {state.message}
        </Alert>
      ) : null}
      <form
        action={formAction}
        onSubmit={(event) => {
          if (!window.confirm(`Delete "${productName}"? This cannot be undone.`)) {
            event.preventDefault();
          }
        }}
      >
        <input type="hidden" name="businessId" value={businessId} />
        <input type="hidden" name="id" value={productId} />
        <SubmitButton variant="danger" size="sm" pendingText="Deleting…">
          <Trash2 aria-hidden="true" className="h-4 w-4" />
          Delete permanently
        </SubmitButton>
      </form>
      <p className="text-xs text-slate-500">
        Products with sales, purchases, or stock history cannot be deleted — archive them instead.
      </p>
    </div>
  );
}
