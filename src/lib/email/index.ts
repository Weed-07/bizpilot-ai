import "server-only";
import { getAppUrl } from "@/lib/env";

export class EmailDeliveryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EmailDeliveryError";
  }
}

export type EmailMessage = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

function read(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value && value.length > 0 ? value : undefined;
}

/**
 * Resend is used when RESEND_API_KEY + EMAIL_FROM are configured.
 * Outside production, the console sender is allowed for local development.
 * Production never prints verification/reset links to logs as a fallback.
 */
export function isEmailDeliveryConfigured(): boolean {
  if (read("RESEND_API_KEY") && read("EMAIL_FROM")) return true;
  return process.env.NODE_ENV !== "production";
}

export async function sendEmail(message: EmailMessage): Promise<{ transport: "resend" | "console" }> {
  const apiKey = read("RESEND_API_KEY");
  const from = read("EMAIL_FROM");

  if (apiKey && from) {
    let response: Response;
    try {
      response = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${apiKey}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
        }),
        signal: AbortSignal.timeout(15_000),
      });
    } catch {
      throw new EmailDeliveryError("The email service could not be reached. Please try again.");
    }
    if (!response.ok) {
      throw new EmailDeliveryError("The email service rejected the message. Please try again later.");
    }
    return { transport: "resend" };
  }

  if (process.env.NODE_ENV !== "production") {
    console.info(
      `[bizpilot:dev-email] to=${message.to} subject=${JSON.stringify(message.subject)}\n${message.text}`,
    );
    return { transport: "console" };
  }

  throw new EmailDeliveryError(
    "Email delivery is not configured. Set RESEND_API_KEY and EMAIL_FROM.",
  );
}

export function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

export function buildVerificationEmail(input: { to: string; name: string; token: string }) {
  const url = `${getAppUrl()}/verify-email?token=${encodeURIComponent(input.token)}`;
  const name = escapeHtml(input.name);
  return {
    to: input.to,
    subject: "Verify your BizPilot AI email",
    text: `Hi ${input.name},\n\nVerify your email to continue setting up BizPilot AI:\n${url}\n\nThis link expires in 24 hours. If you did not create an account, you can ignore this email.`,
    html: `<div style="font-family:Inter,Arial,sans-serif;line-height:1.6;color:#0b1f3a;max-width:560px;margin:0 auto">
  <h1 style="font-size:22px;margin:0 0 12px">Verify your email</h1>
  <p>Hi ${name},</p>
  <p>Confirm your email address to continue setting up your BizPilot AI workspace.</p>
  <p style="margin:24px 0"><a href="${url}" style="background:#2563eb;color:#ffffff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600;display:inline-block">Verify email</a></p>
  <p style="font-size:13px;color:#475569">This link expires in 24 hours. If the button does not work, copy this URL into your browser:<br><span style="word-break:break-all">${escapeHtml(url)}</span></p>
  <p style="font-size:13px;color:#475569">If you did not create an account, you can ignore this email.</p>
</div>`,
  };
}

export function buildPasswordResetEmail(input: { to: string; name: string; token: string }) {
  const url = `${getAppUrl()}/reset-password?token=${encodeURIComponent(input.token)}`;
  const name = escapeHtml(input.name);
  return {
    to: input.to,
    subject: "Reset your BizPilot AI password",
    text: `Hi ${input.name},\n\nReset your BizPilot AI password using this link:\n${url}\n\nThis link expires in 1 hour and can be used once. If you did not request a reset, you can ignore this email.`,
    html: `<div style="font-family:Inter,Arial,sans-serif;line-height:1.6;color:#0b1f3a;max-width:560px;margin:0 auto">
  <h1 style="font-size:22px;margin:0 0 12px">Reset your password</h1>
  <p>Hi ${name},</p>
  <p>We received a request to reset the password for your BizPilot AI account.</p>
  <p style="margin:24px 0"><a href="${url}" style="background:#2563eb;color:#ffffff;padding:12px 20px;border-radius:10px;text-decoration:none;font-weight:600;display:inline-block">Choose a new password</a></p>
  <p style="font-size:13px;color:#475569">This link expires in 1 hour and can be used once. If the button does not work, copy this URL into your browser:<br><span style="word-break:break-all">${escapeHtml(url)}</span></p>
  <p style="font-size:13px;color:#475569">If you did not request a password reset, you can ignore this email. Your password will not change.</p>
</div>`,
  };
}
