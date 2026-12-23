"use client";

import { useActionState } from "react";
import { updateProfileAction } from "@/actions/profile";
import { initialFormState } from "@/actions/state";
import { Alert } from "@/components/ui/alert";
import { Field } from "@/components/ui/form-field";
import { Input, Select } from "@/components/ui/input";
import { SubmitButton } from "@/components/ui/submit-button";
import { LANGUAGES, TIMEZONES } from "@/lib/constants";

export function ProfileForm({
  defaultValues,
}: {
  defaultValues: {
    email: string;
    fullName: string;
    phone: string;
    locale: string;
    timezone: string;
    avatarUrl: string;
  };
}) {
  const [state, formAction] = useActionState(updateProfileAction, initialFormState);
  const errors = state.fieldErrors ?? {};

  return (
    <form action={formAction} noValidate className="space-y-5">
      {state.status === "error" && state.message ? (
        <Alert variant="error" title="Could not update profile">
          {state.message}
        </Alert>
      ) : null}
      {state.status === "success" && state.message ? (
        <Alert variant="success">{state.message}</Alert>
      ) : null}

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Full name" htmlFor="profile-full-name" error={errors.fullName}>
          <Input
            id="profile-full-name"
            name="fullName"
            autoComplete="name"
            defaultValue={defaultValues.fullName}
            maxLength={160}
            required
          />
        </Field>

        <Field label="Email" htmlFor="profile-email" hint="Contact your administrator to change the sign-in email.">
          <Input
            id="profile-email"
            type="email"
            value={defaultValues.email}
            readOnly
            disabled
            aria-describedby="profile-email-hint"
          />
        </Field>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Phone" htmlFor="profile-phone" error={errors.phone} optional>
          <Input
            id="profile-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            defaultValue={defaultValues.phone}
            placeholder="+250 7xx xxx xxx"
            maxLength={32}
          />
        </Field>

        <Field label="Avatar URL" htmlFor="profile-avatar" error={errors.avatarUrl} optional>
          <Input
            id="profile-avatar"
            name="avatarUrl"
            type="url"
            inputMode="url"
            defaultValue={defaultValues.avatarUrl}
            placeholder="https://example.com/avatar.jpg"
            maxLength={2048}
          />
        </Field>
      </div>

      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Language" htmlFor="profile-locale" error={errors.locale}>
          <Select id="profile-locale" name="locale" defaultValue={defaultValues.locale}>
            {LANGUAGES.map((language) => (
              <option key={language.code} value={language.code}>
                {language.label}
              </option>
            ))}
          </Select>
        </Field>

        <Field label="Timezone" htmlFor="profile-timezone" error={errors.timezone}>
          <Select id="profile-timezone" name="timezone" defaultValue={defaultValues.timezone}>
            {TIMEZONES.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll("_", " ")}
              </option>
            ))}
          </Select>
        </Field>
      </div>

      <div className="flex justify-end">
        <SubmitButton pendingText="Saving…">Save profile</SubmitButton>
      </div>
    </form>
  );
}
