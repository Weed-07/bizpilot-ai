"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { isAuthConfigError } from "@/lib/auth";
import { getMembershipsForUser, requireUser } from "@/lib/auth/guards";
import { withUserContext } from "@/lib/db/tenant";
import { deleteBusinessLogo, LogoStorageError, uploadBusinessLogo, type UploadedLogo } from "@/lib/storage";
import { onboardingSchema } from "@/lib/validation/auth";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import { readString } from "./helpers";
import type { FormState } from "./state";

type WorkspaceRow = { business_id: string; slug: string };

function mapOnboardingError(error: unknown): FormState {
  if (isAuthConfigError(error)) {
    return { status: "error", code: "not_configured", message: error.message };
  }
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String((error as { code?: unknown }).code ?? "")
      : "";
  const message = error instanceof Error ? error.message : "";

  if (code === "28000") {
    return { status: "error", code: "not_authenticated", message: "Your session expired. Sign in again." };
  }
  if (message.includes("email_not_verified")) {
    return {
      status: "error",
      code: "account_not_ready",
      message: "Your account could not create a workspace yet. Sign in again and retry.",
    };
  }
  if (code === "22023" || code === "23514" || code === "22P02") {
    return {
      status: "error",
      code: "invalid_input",
      message: "Some business details are invalid. Review the form and try again.",
    };
  }
  console.error("[bizpilot:onboarding] workspace creation failed", { code, message });
  return {
    status: "error",
    code: "workspace_failed",
    message: "We could not create your workspace right now. Please try again shortly.",
  };
}

export async function completeOnboardingAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = onboardingSchema.safeParse({
    name: readString(formData, "name"),
    category: readString(formData, "category"),
    size: readString(formData, "size"),
    country: readString(formData, "country"),
    city: readString(formData, "city"),
    address: readString(formData, "address") || undefined,
    language: readString(formData, "language"),
    currency: readString(formData, "currency"),
    timezone: readString(formData, "timezone"),
    contactEmail: readString(formData, "contactEmail"),
    contactPhone: readString(formData, "contactPhone") || undefined,
    website: readString(formData, "website") || undefined,
    planId: readString(formData, "planId"),
    idempotencyKey: readString(formData, "idempotencyKey"),
  });

  if (!parsed.success) {
    return {
      status: "error",
      message: "Please review the highlighted fields and try again.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  const user = await requireUser();

  let existing;
  try {
    existing = await getMembershipsForUser(user.id);
  } catch (error) {
    return mapOnboardingError(error);
  }
  if (existing.length > 0) {
    redirect(existing.length === 1 ? `/app/${existing[0].businessId}` : "/app");
  }

  let uploadedLogo: UploadedLogo | null = null;
  const logoEntry = formData.get("logo");
  if (logoEntry instanceof File && logoEntry.size > 0) {
    try {
      uploadedLogo = await uploadBusinessLogo({ file: logoEntry, userId: user.id });
    } catch (error) {
      if (error instanceof LogoStorageError) {
        return {
          status: "error",
          message: "Please fix the highlighted field or continue without a logo.",
          fieldErrors: { logo: error.message },
        };
      }
      return mapOnboardingError(error);
    }
  }

  const input = parsed.data;
  let workspace: WorkspaceRow | undefined;
  try {
    const rows = await withUserContext(user.id, async (tx) => {
      return tx<WorkspaceRow[]>`
        select * from public.create_business_workspace(
          ${input.name}::text,
          ${input.category}::public.business_category,
          ${input.size}::public.business_size,
          ${input.country}::text,
          ${input.city}::text,
          ${input.address ?? null}::text,
          ${input.language}::text,
          ${input.currency}::text,
          ${input.timezone}::text,
          ${uploadedLogo?.url ?? null}::text,
          ${input.contactEmail}::text,
          ${input.contactPhone ?? null}::text,
          ${input.website ?? null}::text,
          ${input.planId}::uuid,
          ${input.idempotencyKey}::uuid
        )
      `;
    });
    workspace = rows[0];
  } catch (error) {
    if (uploadedLogo) await deleteBusinessLogo(uploadedLogo);
    return mapOnboardingError(error);
  }

  if (!workspace) {
    if (uploadedLogo) await deleteBusinessLogo(uploadedLogo);
    return {
      status: "error",
      message: "We could not create your workspace right now. Please try again shortly.",
    };
  }

  revalidatePath("/app", "layout");
  redirect(`/app/${workspace.business_id}?onboarded=1`);
}
