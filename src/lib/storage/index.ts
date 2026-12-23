import "server-only";
import { randomUUID } from "crypto";
import { mkdir, unlink, writeFile } from "fs/promises";
import path from "path";
import { createClient } from "@supabase/supabase-js";
import {
  ALLOWED_LOGO_TYPES,
  MAX_LOGO_BYTES,
} from "@/lib/constants";
import { resolveAuthConfig } from "@/lib/env";

export class LogoStorageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LogoStorageError";
  }
}

type LogoKind = "png" | "jpg" | "webp";

const EXT_BY_TYPE: Record<string, { ext: LogoKind; mime: string }> = {
  "image/png": { ext: "png", mime: "image/png" },
  "image/jpeg": { ext: "jpg", mime: "image/jpeg" },
  "image/webp": { ext: "webp", mime: "image/webp" },
};

const MIME_BY_EXT: Record<string, string> = {
  png: "image/png",
  jpg: "image/jpeg",
  webp: "image/webp",
};

function startsWith(bytes: Uint8Array, signature: number[], offset = 0) {
  if (bytes.length < offset + signature.length) return false;
  return signature.every((value, index) => bytes[offset + index] === value);
}

export function detectImageKind(bytes: Uint8Array): LogoKind | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpg";
  if (
    startsWith(bytes, [0x52, 0x49, 0x46, 0x46]) &&
    startsWith(bytes, [0x57, 0x45, 0x42, 0x50], 8)
  ) {
    return "webp";
  }
  return null;
}

/**
 * Validates size, declared MIME type AND magic bytes. SVG is intentionally rejected
 * because it can carry active content.
 */
export async function validateLogoFile(
  file: File,
): Promise<{ ok: true; buffer: Buffer; kind: LogoKind; mime: string } | { ok: false; message: string }> {
  if (file.size === 0) return { ok: false, message: "The selected file is empty." };
  if (file.size > MAX_LOGO_BYTES) return { ok: false, message: "Logo must be 2 MB or smaller." };
  if (!ALLOWED_LOGO_TYPES.includes(file.type as (typeof ALLOWED_LOGO_TYPES)[number])) {
    return { ok: false, message: "Use a PNG, JPG, or WebP image." };
  }
  const buffer = Buffer.from(await file.arrayBuffer());
  const kind = detectImageKind(buffer);
  const expected = EXT_BY_TYPE[file.type];
  if (!kind || !expected || kind !== expected.ext) {
    return { ok: false, message: "The file content does not match a PNG, JPG, or WebP image." };
  }
  return { ok: true, buffer, kind, mime: expected.mime };
}

export type UploadedLogo = { url: string; key: string; provider: "supabase" | "local" };

export async function uploadBusinessLogo(input: {
  file: File;
  userId: string;
}): Promise<UploadedLogo> {
  const validated = await validateLogoFile(input.file);
  if (!validated.ok) throw new LogoStorageError(validated.message);

  const config = resolveAuthConfig();
  const key = `${input.userId}/${randomUUID()}.${validated.kind}`;

  if (config.provider === "supabase") {
    if (!config.serviceRoleKey) {
      throw new LogoStorageError(
        "Logo uploads are not configured on the server. Add SUPABASE_SERVICE_ROLE_KEY or continue without a logo.",
      );
    }
    const supabase = createClient(config.supabaseUrl, config.serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const bucket = process.env.SUPABASE_LOGO_BUCKET?.trim() || "business-logos";
    const { error } = await supabase.storage.from(bucket).upload(key, validated.buffer, {
      contentType: validated.mime,
      cacheControl: "3600",
      upsert: false,
    });
    if (error) {
      throw new LogoStorageError(
        "Could not upload the logo to Supabase Storage. Check the bucket configuration or continue without a logo.",
      );
    }
    const { data } = supabase.storage.from(bucket).getPublicUrl(key);
    return { url: data.publicUrl, key, provider: "supabase" };
  }

  const target = path.join(process.cwd(), "var", "uploads", "logos", input.userId);
  try {
    await mkdir(target, { recursive: true });
    await writeFile(path.join(target, `${path.basename(key)}`), validated.buffer, { flag: "wx" });
  } catch {
    throw new LogoStorageError("Could not save the logo on this server. You can continue without a logo.");
  }
  return { url: `/api/uploads/logos/${key}`, key, provider: "local" };
}

export async function deleteBusinessLogo(logo: UploadedLogo): Promise<void> {
  try {
    if (logo.provider === "supabase") {
      const config = resolveAuthConfig();
      if (config.provider !== "supabase" || !config.serviceRoleKey) return;
      const supabase = createClient(config.supabaseUrl, config.serviceRoleKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const bucket = process.env.SUPABASE_LOGO_BUCKET?.trim() || "business-logos";
      await supabase.storage.from(bucket).remove([logo.key]);
      return;
    }
    const filePath = path.join(process.cwd(), "var", "uploads", "logos", logo.key);
    await unlink(filePath);
  } catch {
    // Best-effort cleanup; a failed cleanup must not hide the original error.
  }
}

export function localLogoFilePath(userId: string, filename: string): string {
  return path.join(process.cwd(), "var", "uploads", "logos", userId, filename);
}

export function logoMimeForExtension(ext: string): string | null {
  return MIME_BY_EXT[ext] ?? null;
}
