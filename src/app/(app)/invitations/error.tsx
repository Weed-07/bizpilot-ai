"use client";

import { RouteError } from "@/components/ui/route-error";

export default function InvitationsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto max-w-3xl px-5 py-10 sm:px-8">
      <RouteError
        error={error}
        reset={reset}
        logLabel="invitations"
        title="We could not load your invitations"
        description="Pending invitations could not be loaded right now. No changes were made. Please try again."
      />
    </div>
  );
}
