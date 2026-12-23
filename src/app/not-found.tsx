import Link from "next/link";
import { Compass } from "lucide-react";
import { BrandLogo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

export default function RootNotFound() {
  return (
    <div className="flex min-h-screen flex-col bg-slate-50">
      <header className="flex h-16 items-center border-b border-slate-200/70 bg-white px-5 sm:px-8">
        <Link href="/" aria-label="BizPilot AI home">
          <BrandLogo />
        </Link>
      </header>
      <main className="flex flex-1 items-center justify-center px-5 py-12">
        <div className="w-full max-w-xl">
          <EmptyState
            className="bg-white shadow-card"
            icon={<Compass aria-hidden="true" className="h-5 w-5" />}
            title="Page not found"
            description="The page you were looking for does not exist or has moved. Check the address or return to your workspace."
            action={
              <div className="flex flex-wrap items-center justify-center gap-3">
                <Link href="/app" className={buttonVariants({ variant: "primary" })}>
                  Go to workspace
                </Link>
                <Link href="/" className={buttonVariants({ variant: "outline" })}>
                  Back to home
                </Link>
              </div>
            }
          />
        </div>
      </main>
    </div>
  );
}
