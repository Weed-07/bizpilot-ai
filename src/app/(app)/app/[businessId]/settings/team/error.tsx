"use client";

import { RouteError } from "@/components/ui/route-error";

export default function TeamError({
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
      logLabel="team"
      title="We could not load team members"
      description="Team details could not be loaded right now. No changes were made. Please try again."
    />
  );
}
