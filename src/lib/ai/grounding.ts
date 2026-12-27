import "server-only";

export function digitsOnly(value: string): string {
  return value.replace(/\D+/g, "");
}

/**
 * Extracts numeric fragments from free text, including localized thousands
 * separators (for example 12,000.00 / 12 000,00 / 12.000,00).
 */
export function extractNumberBlobs(value: string): string[] {
  const withoutListMarkers = value.replace(/^\s*(?:[-*+]\s+)?\d{1,2}[.)]\s+/gm, "");
  const matches = withoutListMarkers.match(/\d+(?:[.,\s\u00A0\u202F'’]\d+)*/g) ?? [];
  return matches.map((match) => digitsOnly(match)).filter((digits) => digits.length > 0);
}

/**
 * Guards model output against fabricated numbers. Every numeric fragment in
 * the candidate must already appear in the verified source material.
 */
export function numbersAreGrounded(candidate: string, source: string): boolean {
  const allowed = new Set(extractNumberBlobs(source));
  const candidateNumbers = extractNumberBlobs(candidate);
  if (candidateNumbers.length === 0) return true;
  return candidateNumbers.every((value) => allowed.has(value));
}
