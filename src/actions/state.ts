export type FormStatus = "idle" | "error" | "success";

export type FormState = {
  status: FormStatus;
  message?: string;
  fieldErrors?: Record<string, string>;
  code?: string;
  email?: string;
};

export const initialFormState: FormState = { status: "idle" };

export function fieldErrorsOf(state: FormState | undefined): Record<string, string> {
  return state?.fieldErrors ?? {};
}
