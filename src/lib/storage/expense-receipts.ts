import "server-only";
import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import { ALLOWED_LOGO_TYPES, MAX_LOGO_BYTES } from "@/lib/constants";
import { resolveAuthConfig } from "@/lib/env";
import { LogoStorageError, detectImageKind } from "./index";

export type UploadedExpenseReceipt = {
  url: string;
  key: string;
  provider: "supabase" | "local";
};

type ReceiptKind = "png" | "jpg" | "webp" | "pdf";

const MIME_BY_KIND: Record<ReceiptKind, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
  pdf: "application/pdf",
};

function startsWith(bytes: Uint8Array, signature: number[]): boolean {
  if (bytes.length < signature.length) return false;
  return signature.every((value, index) => bytes[index] === value);
}

function detectReceiptKind(bytes: Uint8Array): ReceiptKind | null {
  const imageKind = detectImageKind(bytes);
  if (imageKind) return imageKind;
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // %PDF-
  return null;
}

export async function validateReceiptFile(
  file: File,
): Promise<
  | { ok: true; buffer: Buffer; kind: ReceiptKind; mime: string }
  | { ok: false; message: string }
> {
  if (file.size === 0) return { ok: false, message: "The selected receipt file is empty." };
  if (file.size > MAX_LOGO_BYTES) return { ok: false, message: "Receipt must be 2 MB or smaller." };

  const allowedTypes = [...ALLOWED_LOGO_TYPES, "application/pdf"];
  if (!allowedTypes.includes(file.type)) {
    return { ok: false, message: "Use a PNG, JPG, WebP image or PDF up to 2 MB." };
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const kind = detectReceiptKind(buffer);
  if (!kind) {
    return { ok: false, message: "The file content does not match a PNG, JPG, WebP, or PDF file." };
  }
  if (file.type !== MIME_BY_KIND[kind]) {
    return { ok: false, message: "The file type does not match its contents." };
  }
  return { ok: true, buffer, kind, mime: MIME_BY_KIND[kind] };
}

export async function uploadExpenseReceipt(input: {
  file: File;
  businessId: string;
}): Promise<UploadedExpenseReceipt> {
  const validated = await validateReceiptFile(input.file);
  if (!validated.ok) throw new LogoStorageError(validated.message);

  const config = resolveAuthConfig();
  const filename = `${randomUUID()}.${validated.kind}`;
  const key = `${input.businessId}/${filename}`;

  if (config.provider === "supabase" && config.serviceRoleKey) {
    const supabase = createClient(config.supabaseUrl, config.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const bucket = process.env.SUPABASE_EXPENSE_BUCKET?.trim() || "expense-receipts";
    const { error } = await supabase.storage.from(bucket).upload(key, validated.buffer, {
      contentType: validated.mime,
      cacheControl: "3600",
      upsert: false,
    });
    if (error) {
      throw new LogoStorageError("Could not upload the receipt. Try again or save the expense without it.");
    }
    const { data } = supabase.storage.from(bucket).getPublicUrl(key);
    return { url: data.publicUrl, key, provider: "supabase" };
  }

  const target = path.join(process.cwd(), "var", "uploads", "expenses", input.businessId);
  try {
    await mkdir(target, { recursive: true });
    await writeFile(path.join(target, filename), validated.buffer, { flag: "wx" });
  } catch {
    throw new LogoStorageError("Could not save the receipt on this server.");
  }
  return { url: `/api/uploads/expenses/${input.businessId}/${filename}`, key, provider: "local" };
}

export async function deleteExpenseReceipt(receipt: UploadedExpenseReceipt): Promise<void> {
  try {
    if (receipt.provider === "supabase") {
      const config = resolveAuthConfig();
      if (config.provider !== "supabase" || !config.serviceRoleKey) return;
      const supabase = createClient(config.supabaseUrl, config.serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const bucket = process.env.SUPABASE_EXPENSE_BUCKET?.trim() || "expense-receipts";
      await supabase.storage.from(bucket).remove([receipt.key]);
      return;
    }
    await unlink(path.join(process.cwd(), "var", "uploads", "expenses", receipt.key));
  } catch {
    // Best-effort cleanup.
  }
}

export function localExpenseReceiptPath(businessId: string, filename: string): string {
  return path.join(process.cwd(), "var", "uploads", "expenses", businessId, filename);
}

export function receiptMimeForExtension(ext: string): string | null {
  const lowered = ext.toLowerCase();
  if (lowered === "png") return "image/png";
  if (lowered === "jpg") return "image/jpeg";
  if (lowered === "webp") return "image/webp";
  if (lowered === "pdf") return "application/pdf";
  return null;
}
