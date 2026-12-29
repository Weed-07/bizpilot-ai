"use client";

import { RouteError } from "@/components/ui/route-error";

export default function AdminError({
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
      logLabel="admin"
      title="We could not load the platform admin view"
      description="Platform data could not be loaded right now. No changes were made. Please try again."
    />
  );
}
