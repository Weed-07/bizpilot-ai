import Link from "next/link";
import { ServerCrash } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function ConfigErrorPanel({ message }: { message: string }) {
  return (
    <Card>
      <CardHeader>
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-amber-50 text-amber-600">
          <ServerCrash aria-hidden="true" className="h-5 w-5" />
        </div>
        <CardTitle>Authentication is not configured</CardTitle>
        <CardDescription>
          BizPilot AI will not fall back to a demo login. Configure a real auth provider on the server.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <Alert variant="warning">{message}</Alert>
        <div className="rounded-xl bg-slate-50 p-4 text-xs leading-relaxed text-slate-600">
          <p className="font-semibold text-navy-900">Option A — Supabase Auth</p>
          <p>Set NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, DATABASE_URL, NEXT_PUBLIC_APP_URL.</p>
          <p className="mt-3 font-semibold text-navy-900">Option B — Local auth adapter</p>
          <p>Set AUTH_PROVIDER=local, DATABASE_URL (bizpilot_app role), AUTH_SECRET (32+ chars), NEXT_PUBLIC_APP_URL.</p>
          <p className="mt-3">Then apply the SQL migrations in supabase/migrations. See README.md and .env.example.</p>
        </div>
        <Link href="/" className={buttonVariants({ variant: "outline", className: "w-full" })}>
          Back to home
        </Link>
      </CardContent>
    </Card>
  );
}
