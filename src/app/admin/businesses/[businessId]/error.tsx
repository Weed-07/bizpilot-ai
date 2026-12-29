"use client";

import { RouteError } from "@/components/ui/route-error";

export default function AdminBusinessDetailError({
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
      logLabel="admin-business"
      title="We could not load this business"
      description="Business details could not be loaded right now. No changes were made. Please try again."
    />
  );
}
