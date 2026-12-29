"use client";

import { RouteError } from "@/components/ui/route-error";

export default function SubscriptionError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <RouteError
      error={error}
      reset={reset}
      logLabel="subscription"
      title="We could not load subscription details"
      description="Plan and billing information could not be loaded right now. No changes were made. Please try again."
    />
  );
}
