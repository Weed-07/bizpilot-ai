"use client";

import { useActionState, useEffect, useMemo, useRef, useState, type ChangeEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Check,
  CheckCircle2,
  CreditCard,
  ImageUp,
  MapPin,
  Phone,
  Rocket,
  ShieldCheck,
  X,
} from "lucide-react";
import { completeOnboardingAction } from "@/actions/onboarding";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Field } from "@/components/ui/form-field";
import { Input, Select, Textarea } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import {
  ALLOWED_LOGO_TYPES,
  BUSINESS_CATEGORIES,
  BUSINESS_SIZES,
  COUNTRIES,
  CURRENCIES,
  getCountry,
  LANGUAGES,
  MAX_LOGO_BYTES,
  TIMEZONES,
} from "@/lib/constants";
import type { PlanOption } from "@/lib/onboarding/plans";
import {
  onboardingStepBusinessSchema,
  onboardingStepContactSchema,
  onboardingStepLocationSchema,
  onboardingStepPlanSchema,
} from "@/lib/validation/auth";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import { cn, formatMoney, initials } from "@/lib/utils";

type WizardData = {
  name: string;
  category: string;
  size: string;
  country: string;
  city: string;
  address: string;
  language: string;
  currency: string;
  timezone: string;
  contactEmail: string;
  contactPhone: string;
  website: string;
  planId: string;
};

const STEPS = [
  { id: "business", label: "Business", icon: Building2 },
  { id: "location", label: "Location", icon: MapPin },
  { id: "contact", label: "Contact", icon: Phone },
  { id: "plan", label: "Plan", icon: CreditCard },
  { id: "review", label: "Review", icon: Rocket },
] as const;

const STEP_FIELDS: Record<number, string[]> = {
  0: ["name", "category", "size", "country"],
  1: ["city", "address", "language", "currency", "timezone"],
  2: ["contactEmail", "contactPhone", "website"],
  3: ["planId"],
  4: [],
};

function validateStep(step: number, data: WizardData): Record<string, string> {
  if (step === 0) {
    const parsed = onboardingStepBusinessSchema.safeParse({
      name: data.name,
      category: data.category,
      size: data.size,
      country: data.country,
    });
    return parsed.success ? {} : fieldErrorsFromZod(parsed.error);
  }
  if (step === 1) {
    const parsed = onboardingStepLocationSchema.safeParse({
      city: data.city,
      address: data.address,
      language: data.language,
      currency: data.currency,
      timezone: data.timezone,
    });
    return parsed.success ? {} : fieldErrorsFromZod(parsed.error);
  }
  if (step === 2) {
    const parsed = onboardingStepContactSchema.safeParse({
      contactEmail: data.contactEmail,
      contactPhone: data.contactPhone,
      website: data.website,
    });
    return parsed.success ? {} : fieldErrorsFromZod(parsed.error);
  }
  if (step === 3) {
    const parsed = onboardingStepPlanSchema.safeParse({ planId: data.planId });
    return parsed.success ? {} : fieldErrorsFromZod(parsed.error);
  }
  return {};
}

function stepForField(field: string): number {
  for (const [step, fields] of Object.entries(STEP_FIELDS)) {
    if (fields.includes(field)) return Number(step);
  }
  if (field === "logo") return 4;
  return 4;
}

export function OnboardingWizard({
  plans,
  defaultEmail,
}: {
  plans: PlanOption[];
  defaultEmail: string;
}) {
  const [step, setStep] = useState(0);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [idempotencyKey, setIdempotencyKey] = useState("");
  const [logoFile, setLogoFile] = useState<File | null>(null);
  const [logoPreview, setLogoPreview] = useState<string | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const [state, formAction] = useActionState(completeOnboardingAction, initialFormState);

  const rwanda = getCountry("RW");
  const [data, setData] = useState<WizardData>({
    name: "",
    category: "retail",
    size: "solo",
    country: "RW",
    city: "",
    address: "",
    language: rwanda?.defaultLanguage ?? "en",
    currency: rwanda?.defaultCurrency ?? "RWF",
    timezone: rwanda?.defaultTimezone ?? "Africa/Kigali",
    contactEmail: defaultEmail,
    contactPhone: "",
    website: "",
    planId: plans[0]?.id ?? "",
  });

  useEffect(() => {
    setIdempotencyKey(crypto.randomUUID());
  }, []);

  useEffect(() => {
    if (!logoFile) {
      setLogoPreview(null);
      return;
    }
    const url = URL.createObjectURL(logoFile);
    setLogoPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [logoFile]);

  // Jump to the step containing a server-side validation error.
  useEffect(() => {
    if (state.status !== "error" || !state.fieldErrors) return;
    const keys = Object.keys(state.fieldErrors);
    if (keys.length === 0) return;
    const target = Math.min(...keys.map(stepForField));
    if (target < 4) setStep(target);
  }, [state]);

  const selectedPlan = useMemo(
    () => plans.find((plan) => plan.id === data.planId) ?? null,
    [plans, data.planId],
  );

  function update<K extends keyof WizardData>(key: K, value: WizardData[K]) {
    setData((current) => ({ ...current, [key]: value }));
    setErrors((current) => {
      if (!current[key]) return current;
      const next = { ...current };
      delete next[key];
      return next;
    });
  }

  function handleCountryChange(code: string) {
    const country = getCountry(code);
    setData((current) => ({
      ...current,
      country: code,
      currency: country?.defaultCurrency ?? current.currency,
      language: country?.defaultLanguage ?? current.language,
      timezone: country?.defaultTimezone ?? current.timezone,
    }));
    setErrors((current) => {
      const next = { ...current };
      delete next.country;
      delete next.currency;
      delete next.language;
      delete next.timezone;
      return next;
    });
  }

  function nextStep() {
    const stepErrors = validateStep(step, data);
    if (Object.keys(stepErrors).length > 0) {
      setErrors(stepErrors);
      return;
    }
    setErrors({});
    setStep((current) => Math.min(current + 1, STEPS.length - 1));
  }

  function previousStep() {
    setErrors({});
    setStep((current) => Math.max(current - 1, 0));
  }

  function clearLogo() {
    setLogoFile(null);
    if (logoInputRef.current) logoInputRef.current.value = "";
    setErrors((current) => {
      if (!current.logo) return current;
      const next = { ...current };
      delete next.logo;
      return next;
    });
  }

  function handleLogoChange(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0] ?? null;
    if (!file) {
      clearLogo();
      return;
    }
    if (!ALLOWED_LOGO_TYPES.includes(file.type as (typeof ALLOWED_LOGO_TYPES)[number])) {
      setLogoFile(null);
      event.target.value = "";
      setErrors((current) => ({ ...current, logo: "Use a PNG, JPG, or WebP image." }));
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      setLogoFile(null);
      event.target.value = "";
      setErrors((current) => ({ ...current, logo: "Logo must be 2 MB or smaller." }));
      return;
    }
    setErrors((current) => {
      const next = { ...current };
      delete next.logo;
      return next;
    });
    setLogoFile(file);
  }

  const mergedErrors = useMemo(() => {
    const serverErrors = state.status === "error" ? state.fieldErrors ?? {} : {};
    return { ...serverErrors, ...errors };
  }, [errors, state]);

  const categoryLabel =
    BUSINESS_CATEGORIES.find((item) => item.value === data.category)?.label ?? data.category;
  const sizeLabel = BUSINESS_SIZES.find((item) => item.value === data.size)?.label ?? data.size;
  const languageLabel = LANGUAGES.find((item) => item.code === data.language)?.label ?? data.language;
  const countryLabel = getCountry(data.country)?.name ?? data.country;

  if (plans.length === 0) {
    return (
      <Card>
        <CardContent className="p-7">
          <EmptyState
            icon={<CreditCard aria-hidden="true" className="h-5 w-5" />}
            title="No plans are available yet"
            description="An administrator needs to seed subscription_plans before workspaces can be created. No demo plan has been substituted."
          />
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-6">
      <ol className="flex items-center gap-1.5 overflow-x-auto pb-1" aria-label="Onboarding progress">
        {STEPS.map((item, index) => {
          const active = index === step;
          const complete = index < step;
          return (
            <li key={item.id} className="flex min-w-0 flex-1 items-center gap-1.5">
              <div
                aria-current={active ? "step" : undefined}
                className={cn(
                  "flex min-w-0 flex-1 items-center gap-2 rounded-xl border px-2.5 py-2 text-xs font-medium transition",
                  active && "border-brand-200 bg-brand-50 text-brand-800 shadow-sm",
                  complete && !active && "border-emerald-100 bg-emerald-50/70 text-emerald-800",
                  !active && !complete && "border-slate-200 bg-white text-slate-500",
                )}
              >
                <span
                  className={cn(
                    "flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-[11px] font-semibold",
                    active && "bg-brand-600 text-white",
                    complete && !active && "bg-emerald-600 text-white",
                    !active && !complete && "bg-slate-100 text-slate-500",
                  )}
                >
                  {complete ? <Check aria-hidden="true" className="h-3.5 w-3.5" /> : index + 1}
                </span>
                <span className="truncate">{item.label}</span>
              </div>
              {index < STEPS.length - 1 ? (
                <span aria-hidden="true" className="h-px w-2 shrink-0 bg-slate-200 sm:w-3" />
              ) : null}
            </li>
          );
        })}
      </ol>

      <Card className="shadow-lift">
        <CardContent className="p-6 sm:p-8">
          <form action={formAction} noValidate className="space-y-6">
            {/* All values are submitted through hidden inputs so every step survives navigation. */}
            <input type="hidden" name="name" value={data.name} />
            <input type="hidden" name="category" value={data.category} />
            <input type="hidden" name="size" value={data.size} />
            <input type="hidden" name="country" value={data.country} />
            <input type="hidden" name="city" value={data.city} />
            <input type="hidden" name="address" value={data.address} />
            <input type="hidden" name="language" value={data.language} />
            <input type="hidden" name="currency" value={data.currency} />
            <input type="hidden" name="timezone" value={data.timezone} />
            <input type="hidden" name="contactEmail" value={data.contactEmail} />
            <input type="hidden" name="contactPhone" value={data.contactPhone} />
            <input type="hidden" name="website" value={data.website} />
            <input type="hidden" name="planId" value={data.planId} />
            <input type="hidden" name="idempotencyKey" value={idempotencyKey} />
            {/* Kept mounted across steps so a chosen logo survives Back/Continue navigation. */}
            <input
              ref={logoInputRef}
              id="onboarding-logo"
              name="logo"
              type="file"
              accept={ALLOWED_LOGO_TYPES.join(",")}
              onChange={handleLogoChange}
              className="sr-only"
              tabIndex={-1}
            />

            {state.status === "error" && state.message ? (
              <Alert variant="error" title="Workspace not created yet">
                {state.message}
              </Alert>
            ) : null}

            {step === 0 ? (
              <section aria-labelledby="step-business" className="space-y-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Step 1 of 5</p>
                  <h2 id="step-business" className="mt-1.5 text-xl font-semibold tracking-tight text-navy-900">
                    Tell us about your business
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    This becomes the identity of your workspace. You can refine details later.
                  </p>
                </div>

                <Field label="Business name" htmlFor="onboarding-name" error={mergedErrors.name}>
                  <Input
                    id="onboarding-name"
                    value={data.name}
                    onChange={(event) => update("name", event.target.value)}
                    placeholder="e.g. Kigali Fresh Market"
                    autoComplete="organization"
                    maxLength={120}
                    required
                  />
                </Field>

                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Business category" htmlFor="onboarding-category" error={mergedErrors.category}>
                    <Select
                      id="onboarding-category"
                      value={data.category}
                      onChange={(event) => update("category", event.target.value)}
                    >
                      {BUSINESS_CATEGORIES.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Team size" htmlFor="onboarding-size" error={mergedErrors.size}>
                    <Select
                      id="onboarding-size"
                      value={data.size}
                      onChange={(event) => update("size", event.target.value)}
                    >
                      {BUSINESS_SIZES.map((item) => (
                        <option key={item.value} value={item.value}>
                          {item.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <Field label="Country" htmlFor="onboarding-country" error={mergedErrors.country} hint="We use this to suggest your currency, language, and timezone.">
                  <Select
                    id="onboarding-country"
                    value={data.country}
                    onChange={(event) => handleCountryChange(event.target.value)}
                  >
                    {COUNTRIES.map((country) => (
                      <option key={country.code} value={country.code}>
                        {country.name}
                      </option>
                    ))}
                  </Select>
                </Field>
              </section>
            ) : null}

            {step === 1 ? (
              <section aria-labelledby="step-location" className="space-y-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Step 2 of 5</p>
                  <h2 id="step-location" className="mt-1.5 text-xl font-semibold tracking-tight text-navy-900">
                    Location and regional settings
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    Choose how your business operates day to day. These settings appear on records and invoices.
                  </p>
                </div>

                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="City" htmlFor="onboarding-city" error={mergedErrors.city}>
                    <Input
                      id="onboarding-city"
                      value={data.city}
                      onChange={(event) => update("city", event.target.value)}
                      placeholder="e.g. Kigali"
                      autoComplete="address-level2"
                      maxLength={120}
                      required
                    />
                  </Field>
                  <Field label="Currency" htmlFor="onboarding-currency" error={mergedErrors.currency}>
                    <Select
                      id="onboarding-currency"
                      value={data.currency}
                      onChange={(event) => update("currency", event.target.value)}
                    >
                      {CURRENCIES.map((item) => (
                        <option key={item.code} value={item.code}>
                          {item.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>

                <Field label="Street address" htmlFor="onboarding-address" error={mergedErrors.address} optional>
                  <Textarea
                    id="onboarding-address"
                    value={data.address}
                    onChange={(event) => update("address", event.target.value)}
                    placeholder="Street, building, or area"
                    maxLength={240}
                    rows={2}
                  />
                </Field>

                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Language" htmlFor="onboarding-language" error={mergedErrors.language}>
                    <Select
                      id="onboarding-language"
                      value={data.language}
                      onChange={(event) => update("language", event.target.value)}
                    >
                      {LANGUAGES.map((item) => (
                        <option key={item.code} value={item.code}>
                          {item.label}
                        </option>
                      ))}
                    </Select>
                  </Field>
                  <Field label="Timezone" htmlFor="onboarding-timezone" error={mergedErrors.timezone}>
                    <Select
                      id="onboarding-timezone"
                      value={data.timezone}
                      onChange={(event) => update("timezone", event.target.value)}
                    >
                      {TIMEZONES.map((zone) => (
                        <option key={zone} value={zone}>
                          {zone.replaceAll("_", " ")}
                        </option>
                      ))}
                    </Select>
                  </Field>
                </div>
              </section>
            ) : null}

            {step === 2 ? (
              <section aria-labelledby="step-contact" className="space-y-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Step 3 of 5</p>
                  <h2 id="step-contact" className="mt-1.5 text-xl font-semibold tracking-tight text-navy-900">
                    How customers reach you
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    We use your business email for account and billing notices. It can differ from your sign-in email.
                  </p>
                </div>

                <Field label="Business contact email" htmlFor="onboarding-contact-email" error={mergedErrors.contactEmail}>
                  <Input
                    id="onboarding-contact-email"
                    type="email"
                    inputMode="email"
                    value={data.contactEmail}
                    onChange={(event) => update("contactEmail", event.target.value)}
                    placeholder="hello@yourbusiness.com"
                    autoComplete="email"
                    maxLength={320}
                    required
                  />
                </Field>

                <div className="grid gap-5 sm:grid-cols-2">
                  <Field label="Phone number" htmlFor="onboarding-contact-phone" error={mergedErrors.contactPhone} optional>
                    <Input
                      id="onboarding-contact-phone"
                      type="tel"
                      value={data.contactPhone}
                      onChange={(event) => update("contactPhone", event.target.value)}
                      placeholder="+250 7xx xxx xxx"
                      autoComplete="tel"
                      maxLength={32}
                    />
                  </Field>
                  <Field label="Website" htmlFor="onboarding-website" error={mergedErrors.website} optional>
                    <Input
                      id="onboarding-website"
                      type="url"
                      inputMode="url"
                      value={data.website}
                      onChange={(event) => update("website", event.target.value)}
                      placeholder="https://yourbusiness.com"
                      autoComplete="url"
                      maxLength={300}
                    />
                  </Field>
                </div>
              </section>
            ) : null}

            {step === 3 ? (
              <section aria-labelledby="step-plan" className="space-y-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Step 4 of 5</p>
                  <h2 id="step-plan" className="mt-1.5 text-xl font-semibold tracking-tight text-navy-900">
                    Choose a starting plan
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    Pick the plan that fits today. You can change it later when billing tools are added.
                  </p>
                </div>

                {mergedErrors.planId ? (
                  <Alert variant="error">{mergedErrors.planId}</Alert>
                ) : null}

                <div className="grid gap-3">
                  {plans.map((plan) => {
                    const selected = data.planId === plan.id;
                    return (
                      <button
                        key={plan.id}
                        type="button"
                        onClick={() => update("planId", plan.id)}
                        aria-pressed={selected}
                        className={cn(
                          "w-full rounded-2xl border p-4 text-left transition sm:p-5",
                          selected
                            ? "border-brand-500 bg-brand-50/60 ring-2 ring-brand-500/20"
                            : "border-slate-200 bg-white hover:border-brand-300 hover:bg-slate-50",
                        )}
                      >
                        <div className="flex items-start justify-between gap-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="text-base font-semibold text-navy-900">{plan.name}</span>
                              {plan.trialDays > 0 ? (
                                <span className="rounded-full bg-emerald-100 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
                                  {plan.trialDays}-day trial
                                </span>
                              ) : plan.priceMonthly === 0 ? (
                                <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                                  Free
                                </span>
                              ) : (
                                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[11px] font-semibold text-amber-800">
                                  Payment setup later
                                </span>
                              )}
                            </div>
                            <p className="mt-1 text-sm leading-relaxed text-slate-600">{plan.description}</p>
                          </div>
                          <div className="shrink-0 text-right">
                            <p className="text-lg font-semibold tracking-tight text-navy-900">
                              {formatMoney(plan.priceMonthly, plan.currency)}
                            </p>
                            <p className="text-xs text-slate-500">per month</p>
                          </div>
                        </div>
                        {plan.features.length > 0 ? (
                          <ul className="mt-3 grid gap-1.5 text-xs text-slate-600 sm:grid-cols-2">
                            {plan.features.map((feature) => (
                              <li key={feature} className="flex items-start gap-1.5">
                                <CheckCircle2 aria-hidden="true" className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-600" />
                                <span>{feature}</span>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                      </button>
                    );
                  })}
                </div>

                <Alert variant="info">
                  No payment is collected in this stage. Free plans activate immediately; plans with a trial start a trial;
                  other paid plans stay pending payment until billing is added.
                </Alert>
              </section>
            ) : null}

            {step === 4 ? (
              <section aria-labelledby="step-review" className="space-y-5">
                <div>
                  <p className="text-xs font-semibold uppercase tracking-[0.14em] text-brand-600">Step 5 of 5</p>
                  <h2 id="step-review" className="mt-1.5 text-xl font-semibold tracking-tight text-navy-900">
                    Review and create your workspace
                  </h2>
                  <p className="mt-1 text-sm leading-relaxed text-slate-600">
                    Creating the workspace also adds you as owner and sets up the default roles: Owner, Administrator,
                    Manager, Accountant, Cashier, and Viewer.
                  </p>
                </div>

                <dl className="grid gap-4 rounded-2xl border border-slate-200 bg-slate-50/70 p-5 sm:grid-cols-2">
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Business</dt>
                    <dd className="mt-1 text-sm font-semibold text-navy-900">{data.name || "—"}</dd>
                    <dd className="text-sm text-slate-600">
                      {categoryLabel} · {sizeLabel}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Location</dt>
                    <dd className="mt-1 text-sm font-semibold text-navy-900">
                      {data.city || "—"}, {countryLabel}
                    </dd>
                    <dd className="text-sm text-slate-600">{data.address || "No street address"}</dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Regional settings</dt>
                    <dd className="mt-1 text-sm text-slate-700">
                      {languageLabel} · {data.currency} · {data.timezone.replaceAll("_", " ")}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Contact</dt>
                    <dd className="mt-1 text-sm text-slate-700">{data.contactEmail || "—"}</dd>
                    <dd className="text-sm text-slate-600">{data.contactPhone || "No phone"}</dd>
                    <dd className="truncate text-sm text-slate-600">{data.website || "No website"}</dd>
                  </div>
                  <div className="sm:col-span-2">
                    <dt className="text-xs font-medium uppercase tracking-wide text-slate-500">Plan</dt>
                    <dd className="mt-1 text-sm font-semibold text-navy-900">
                      {selectedPlan
                        ? `${selectedPlan.name} — ${formatMoney(selectedPlan.priceMonthly, selectedPlan.currency)}/month${
                            selectedPlan.trialDays > 0 ? ` · ${selectedPlan.trialDays}-day trial` : ""
                          }`
                        : "No plan selected"}
                    </dd>
                  </div>
                </dl>

                <div className="space-y-2">
                  <p className="text-sm font-medium text-navy-900">
                    Business logo <span className="font-normal text-slate-500">(optional)</span>
                  </p>
                  <div className="flex flex-col gap-4 rounded-2xl border border-dashed border-slate-300 p-4 sm:flex-row sm:items-center">
                    <div className="flex h-20 w-20 shrink-0 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-50">
                      {logoPreview ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={logoPreview} alt="Logo preview" className="h-full w-full object-cover" />
                      ) : data.name ? (
                        <span className="text-xl font-semibold text-navy-700">{initials(data.name)}</span>
                      ) : (
                        <ImageUp aria-hidden="true" className="h-6 w-6 text-slate-400" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          variant="outline"
                          size="sm"
                          onClick={() => logoInputRef.current?.click()}
                        >
                          <ImageUp aria-hidden="true" className="h-4 w-4" />
                          {logoFile ? "Change logo" : "Choose logo"}
                        </Button>
                        {logoFile ? (
                          <Button variant="ghost" size="sm" onClick={clearLogo}>
                            <X aria-hidden="true" className="h-3.5 w-3.5" />
                            Remove
                          </Button>
                        ) : null}
                      </div>
                      <p className="text-xs leading-relaxed text-slate-500">
                        PNG, JPG, or WebP up to 2 MB. {logoFile ? logoFile.name : "You can add or change this later."}
                      </p>
                      {mergedErrors.logo ? (
                        <p role="alert" className="text-xs font-medium text-red-600">
                          {mergedErrors.logo}
                        </p>
                      ) : null}
                    </div>
                  </div>
                </div>
              </section>
            ) : null}

            <div className="flex flex-col-reverse gap-3 border-t border-slate-100 pt-5 sm:flex-row sm:items-center sm:justify-between">
              {step > 0 ? (
                <Button variant="ghost" onClick={previousStep}>
                  <ArrowLeft aria-hidden="true" className="h-4 w-4" />
                  Back
                </Button>
              ) : (
                <span className="hidden sm:block" />
              )}

              {step < STEPS.length - 1 ? (
                <Button onClick={nextStep} className="w-full sm:w-auto">
                  Continue
                  <ArrowRight aria-hidden="true" className="h-4 w-4" />
                </Button>
              ) : (
                <SubmitButton
                  className="w-full sm:w-auto"
                  pendingText="Creating workspace…"
                  disabled={!idempotencyKey || !data.planId}
                >
                  <Rocket aria-hidden="true" className="h-4 w-4" />
                  Create workspace
                </SubmitButton>
              )}
            </div>

            <p className="flex items-center justify-center gap-1.5 text-center text-xs text-slate-500">
              <ShieldCheck aria-hidden="true" className="h-3.5 w-3.5 text-brand-500" />
              Your workspace is created in one atomic step with you as the owner.
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
