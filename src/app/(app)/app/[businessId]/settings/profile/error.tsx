"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function ProfileError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[bizpilot:profile] page error", { digest: error.digest });
  }, [error]);

  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
          <AlertTriangle aria-hidden="true" className="h-5 w-5" />
        </div>
        <CardTitle>We could not load your profile</CardTitle>
        <CardDescription>
          Your account details could not be loaded right now. No changes were made. Please try again.
        </CardDescription>
      </CardHeader>
      <CardContent>
        <Button onClick={reset}>
          <RefreshCw aria-hidden="true" className="h-4 w-4" />
          Try again
        </Button>
      </CardContent>
    </Card>
  );
}
