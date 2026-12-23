import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { BrandLogo } from "@/components/brand/logo";

export const dynamic = "force-dynamic";

export default function OnboardingLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="relative min-h-screen overflow-hidden bg-slate-50">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-gradient-to-b from-navy-900 via-navy-900 to-navy-900/0"
      />
      <div aria-hidden="true" className="surface-grid pointer-events-none absolute inset-x-0 top-0 h-72 opacity-[0.08]" />

      <header className="relative mx-auto flex h-20 max-w-4xl items-center justify-between px-5 sm:px-8">
        <Link href="/" className="rounded-xl" aria-label="BizPilot AI home">
          <BrandLogo tone="light" />
        </Link>
        <span className="inline-flex items-center gap-1.5 rounded-full border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-medium text-brand-50 backdrop-blur">
          <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
          Secure workspace setup
        </span>
      </header>

      <main className="relative mx-auto max-w-4xl px-5 pb-16 pt-8 sm:px-8 sm:pt-10">{children}</main>

      <footer className="relative mx-auto max-w-4xl px-5 pb-8 text-center text-xs text-slate-500 sm:px-8">
        Need help? Contact your BizPilot administrator. Your progress stays on this device until you create the workspace.
      </footer>
    </div>
  );
}
