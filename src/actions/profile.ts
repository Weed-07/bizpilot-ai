"use server";

import { revalidatePath } from "next/cache";
import { getAuthAdapter, isAuthConfigError } from "@/lib/auth";
import { requireVerifiedUser } from "@/lib/auth/guards";
import { withUserContext } from "@/lib/db/tenant";
import { changePasswordSchema, profileSchema } from "@/lib/validation/auth";
import { fieldErrorsFromZod } from "@/lib/validation/common";
import { readString } from "./helpers";
import type { FormState } from "./state";

function configFailure(error: unknown): FormState {
  if (isAuthConfigError(error)) {
    return { status: "error", code: "not_configured", message: error.message };
  }
  console.error("[bizpilot:profile] unexpected configuration error");
  return {
    status: "error",
    message: "Profile services are not available right now. Check the server configuration.",
  };
}

export async function updateProfileAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = profileSchema.safeParse({
    fullName: readString(formData, "fullName"),
    phone: readString(formData, "phone") || undefined,
    locale: readString(formData, "locale"),
    timezone: readString(formData, "timezone"),
    avatarUrl: readString(formData, "avatarUrl") || undefined,
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  try {
    const user = await requireVerifiedUser();
    const input = parsed.data;
    await withUserContext(user.id, async (tx) => {
      await tx`
        update public.users
        set full_name = ${input.fullName},
            phone = ${input.phone ?? null},
            locale = ${input.locale},
            timezone = ${input.timezone},
            avatar_url = ${input.avatarUrl ?? null}
        where id = ${user.id}::uuid
      `;
    });
    revalidatePath("/app", "layout");
    return { status: "success", message: "Profile updated." };
  } catch (error) {
    if (isAuthConfigError(error)) return configFailure(error);
    console.error("[bizpilot:profile] profile update failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      status: "error",
      message: "We could not update your profile right now. Please try again shortly.",
    };
  }
}

export async function changePasswordAction(
  _prevState: FormState,
  formData: FormData,
): Promise<FormState> {
  const parsed = changePasswordSchema.safeParse({
    currentPassword: readString(formData, "currentPassword") || undefined,
    password: readString(formData, "password"),
    confirmPassword: readString(formData, "confirmPassword"),
  });
  if (!parsed.success) {
    return {
      status: "error",
      message: "Please fix the highlighted fields.",
      fieldErrors: fieldErrorsFromZod(parsed.error),
    };
  }

  try {
    await requireVerifiedUser();
    const adapter = getAuthAdapter();
    const result = await adapter.changePassword({
      currentPassword: parsed.data.currentPassword,
      newPassword: parsed.data.password,
    });
    if (!result.ok) {
      return {
        status: "error",
        code: result.code,
        message: result.message,
        fieldErrors: result.fieldErrors,
      };
    }
    revalidatePath("/app", "layout");
    return { status: "success", message: result.message };
  } catch (error) {
    if (isAuthConfigError(error)) return configFailure(error);
    console.error("[bizpilot:profile] password change failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      status: "error",
      message: "We could not update your password right now. Please try again shortly.",
    };
  }
}

export async function revokeOtherSessionsAction(
  _prevState: FormState,
  _formData: FormData,
): Promise<FormState> {
  try {
    await requireVerifiedUser();
    const adapter = getAuthAdapter();
    const result = await adapter.revokeOtherSessions();
    if (!result.ok) {
      return { status: "error", code: result.code, message: result.message };
    }
    revalidatePath("/app", "layout");
    return { status: "success", message: result.message };
  } catch (error) {
    if (isAuthConfigError(error)) return configFailure(error);
    console.error("[bizpilot:profile] revoke sessions failed", {
      message: error instanceof Error ? error.message : "unknown",
    });
    return {
      status: "error",
      message: "We could not sign out your other sessions right now. Please try again shortly.",
    };
  }
}
