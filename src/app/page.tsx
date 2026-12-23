import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Boxes,
  BrainCircuit,
  CheckCircle2,
  FileText,
  Minus,
  ShieldCheck,
} from "lucide-react";
import { BrandLogo } from "@/components/brand/logo";
import { buttonVariants } from "@/components/ui/button";

const operations = [
  {
    icon: BarChart3,
    title: "Sales that stay connected",
    description: "Record sales, attach customers, and follow every transaction through to payment.",
  },
  {
    icon: Boxes,
    title: "Inventory you can trust",
    description: "Track stock movements, suppliers, and reorder levels without spreadsheet guesswork.",
  },
  {
    icon: FileText,
    title: "Invoices and expenses in one place",
    description: "Send clear invoices, match payments, and understand where money goes each month.",
  },
];

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-white">
      <header className="sticky top-0 z-30 border-b border-slate-200/70 bg-white/85 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5 sm:px-8">
          <Link href="/" aria-label="BizPilot AI home" className="rounded-xl">
            <BrandLogo />
          </Link>
          <nav className="flex items-center gap-2 sm:gap-3" aria-label="Main navigation">
            <Link href="/login" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              Sign in
            </Link>
            <Link href="/register" className={buttonVariants({ variant: "primary", size: "sm" })}>
              Get started
              <ArrowRight aria-hidden="true" className="h-4 w-4" />
            </Link>
          </nav>
        </div>
      </header>

      <main>
        <section className="relative overflow-hidden bg-navy-900 text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -right-32 -top-24 h-[28rem] w-[28rem] rounded-full bg-brand-500/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-32 left-1/4 h-96 w-96 rounded-full bg-brand-400/10 blur-3xl"
          />
          <div aria-hidden="true" className="surface-grid absolute inset-0 opacity-[0.1]" />

          <div className="relative mx-auto grid max-w-6xl gap-12 px-5 py-20 sm:px-8 lg:grid-cols-[1.1fr_0.9fr] lg:items-center lg:py-28">
            <div className="space-y-7">
              <span className="inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-medium text-brand-100">
                <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5" />
                Built for growing businesses
              </span>
              <h1 className="text-balance text-4xl font-semibold leading-[1.08] tracking-tight sm:text-5xl lg:text-6xl">
                Your business, finally in focus.
              </h1>
              <p className="max-w-xl text-lg leading-relaxed text-slate-300">
                BizPilot AI brings sales, inventory, invoicing, and a practical AI copilot into one calm, secure workspace — so you can spend less time chasing paperwork and more time making decisions.
              </p>
              <div className="flex flex-col gap-3 sm:flex-row">
                <Link href="/register" className={buttonVariants({ size: "lg", className: "bg-brand-500 hover:bg-brand-400" })}>
                  Create your workspace
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Link>
                <Link
                  href="/login"
                  className={buttonVariants({
                    size: "lg",
                    variant: "outline",
                    className: "border-white/20 bg-white/5 text-white hover:border-white/40 hover:bg-white/10",
                  })}
                >
                  Sign in to BizPilot
                </Link>
              </div>
              <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-slate-300">
                {["Instant account setup", "Workspace onboarding", "Tenant-isolated data"].map((item) => (
                  <li key={item} className="flex items-center gap-2">
                    <CheckCircle2 aria-hidden="true" className="h-4 w-4 text-brand-300" />
                    {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="relative">
              <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-3 shadow-2xl backdrop-blur-sm">
                <div className="rounded-2xl bg-white p-6 text-navy-900">
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-xs font-medium uppercase tracking-[0.14em] text-slate-500">
                        Workspace setup
                      </p>
                      <p className="mt-1 text-lg font-semibold">A strong foundation first</p>
                    </div>
                    <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
                      Stage 1
                    </span>
                  </div>
                  <div className="mt-6 space-y-4">
                    {[
                      ["Secure account and server-side sessions", true],
                      ["Business profile, currency, and plan", true],
                      ["Owner membership and default roles", true],
                      ["Sales, inventory, and AI modules", false],
                    ].map(([label, ready]) => (
                      <div key={String(label)} className="flex items-center gap-3 rounded-xl border border-slate-100 bg-slate-50/70 px-3.5 py-3">
                        <span
                          className={
                            ready
                              ? "flex h-6 w-6 items-center justify-center rounded-full bg-brand-600 text-white"
                              : "flex h-6 w-6 items-center justify-center rounded-full border border-dashed border-slate-300 text-slate-400"
                          }
                        >
                          {ready ? (
                            <CheckCircle2 aria-hidden="true" className="h-3.5 w-3.5" />
                          ) : (
                            <Minus aria-hidden="true" className="h-3.5 w-3.5" />
                          )}
                        </span>
                        <span className="text-sm font-medium text-navy-900">{label}</span>
                      </div>
                    ))}
                  </div>
                  <p className="mt-5 rounded-xl bg-brand-50 px-3.5 py-3 text-xs leading-relaxed text-brand-900">
                    No demo data, no fake dashboards. Your workspace starts clean and ready for the operations modules arriving in Stage 2.
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="mx-auto max-w-6xl px-5 py-20 sm:px-8">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold uppercase tracking-[0.14em] text-brand-600">What BizPilot is built for</p>
            <h2 className="mt-3 text-3xl font-semibold tracking-tight text-navy-900 sm:text-4xl">
              The everyday work of running a business, in one place.
            </h2>
            <p className="mt-4 text-base leading-relaxed text-slate-600">
              Start with a secure workspace today. The sales, inventory, and finance tools below are the next stage in the BizPilot roadmap.
            </p>
          </div>

          <div className="mt-12 grid gap-6 md:grid-cols-3">
            {operations.map((item) => (
              <article key={item.title} className="rounded-2xl border border-slate-200/80 bg-white p-6 shadow-card">
                <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-600">
                  <item.icon aria-hidden="true" className="h-5 w-5" />
                </div>
                <h3 className="mt-5 text-base font-semibold text-navy-900">{item.title}</h3>
                <p className="mt-2 text-sm leading-relaxed text-slate-600">{item.description}</p>
              </article>
            ))}
          </div>

          <div className="mt-6 flex flex-col items-start gap-5 rounded-2xl border border-brand-100 bg-brand-50/70 p-7 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-start gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-white text-brand-600 shadow-sm">
                <BrainCircuit aria-hidden="true" className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-navy-900">An AI copilot grounded in your business</h3>
                <p className="mt-1 max-w-2xl text-sm leading-relaxed text-slate-600">
                  AI conversations are designed to run through server-side routes only, scoped to your workspace and your role. API keys never reach the browser.
                </p>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-200 bg-slate-50">
        <div className="mx-auto flex max-w-6xl flex-col items-center justify-between gap-4 px-5 py-8 sm:flex-row sm:px-8">
          <BrandLogo />
          <p className="text-xs text-slate-500">
            © {new Date().getFullYear()} BizPilot AI · Secure, tenant-isolated business operations.
          </p>
        </div>
      </footer>
    </div>
  );
}
