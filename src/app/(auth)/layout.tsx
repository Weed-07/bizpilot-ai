import Link from "next/link";
import { CheckCircle2, ShieldCheck, Sparkles } from "lucide-react";
import { BrandLogo } from "@/components/brand/logo";

export const dynamic = "force-dynamic";

const highlights = [
  "One calm workspace for sales, stock, invoices, and expenses.",
  "Tenant-isolated data with server-enforced access for every business.",
  "Practical AI help that works from your real business records.",
];

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-screen bg-slate-50 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,0.95fr)]">
      <aside className="relative hidden overflow-hidden bg-navy-900 lg:flex">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -left-28 top-1/4 h-96 w-96 rounded-full bg-brand-500/20 blur-3xl"
        />
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 bottom-0 h-96 w-96 rounded-full bg-brand-400/10 blur-3xl"
        />
        <div aria-hidden="true" className="surface-grid absolute inset-0 opacity-[0.12]" />

        <div className="relative flex w-full flex-col justify-between p-10 xl:p-14">
          <Link href="/" className="w-fit rounded-xl" aria-label="BizPilot AI home">
            <BrandLogo tone="light" />
          </Link>

          <div className="max-w-xl space-y-8 py-12">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-brand-100">
              <Sparkles aria-hidden="true" className="h-3.5 w-3.5" />
              Business operations, simplified
            </div>
            <div className="space-y-4">
              <h1 className="text-balance text-4xl font-semibold leading-[1.1] tracking-tight text-white xl:text-5xl">
                Run your business with clarity, not clutter.
              </h1>
              <p className="max-w-lg text-base leading-relaxed text-slate-300">
                BizPilot AI gives growing businesses a secure operational home — and an AI copilot that understands the numbers behind the work.
              </p>
            </div>
            <ul className="space-y-3.5">
              {highlights.map((item) => (
                <li key={item} className="flex gap-3 text-sm leading-relaxed text-slate-200">
                  <CheckCircle2 aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0 text-brand-300" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck aria-hidden="true" className="h-4 w-4 text-brand-300" />
            <span>Server-side sessions · Row Level Security · Zod-validated input</span>
          </div>
        </div>
      </aside>

      <main className="flex min-h-screen flex-col px-5 py-6 sm:px-8 lg:px-12">
        <div className="flex items-center justify-between lg:hidden">
          <Link href="/" aria-label="BizPilot AI home">
            <BrandLogo />
          </Link>
          <Link href="/" className="text-sm font-medium text-slate-600 hover:text-navy-900">
            Home
          </Link>
        </div>

        <div className="flex flex-1 items-center justify-center py-10">
          <div className="w-full max-w-md">{children}</div>
        </div>

        <p className="text-center text-xs text-slate-500">
          © {new Date().getFullYear()} BizPilot AI · Secure workspace access
        </p>
      </main>
    </div>
  );
}
