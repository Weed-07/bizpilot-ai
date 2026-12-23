/**
 * Allows only same-origin absolute paths. Rejects protocol-relative URLs,
 * backslashes, control characters, and anything that resolves off-origin.
 */
export function sanitizeNextPath(input: string | null | undefined, fallback = "/app"): string {
  if (!input) return fallback;
  const trimmed = input.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//")) return fallback;
  if (trimmed.includes("\\") || /[\u0000-\u001f]/.test(trimmed)) return fallback;
  try {
    const base = "http://internal.invalid";
    const resolved = new URL(trimmed, base);
    if (resolved.origin !== base) return fallback;
    return `${resolved.pathname}${resolved.search}${resolved.hash}`;
  } catch {
    return fallback;
  }
}
