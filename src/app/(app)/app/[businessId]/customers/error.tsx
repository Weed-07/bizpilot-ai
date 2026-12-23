"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export default function CustomersError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error("[bizpilot:customers] page error", { digest: error.digest });
  }, [error]);

  return (
    <Card className="mx-auto max-w-lg">
      <CardHeader>
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
          <AlertTriangle aria-hidden="true" className="h-5 w-5" />
        </div>
        <CardTitle>We could not load customers</CardTitle>
        <CardDescription>
          The customer view failed to load. No customer records were changed. Please try again.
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
