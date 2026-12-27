import "server-only";

export type AiRateLimitScope = "chat" | "marketing" | "conversations" | "actions";

const LIMITS: Record<AiRateLimitScope, { limit: number; windowMs: number }> = {
  chat: { limit: 30, windowMs: 60_000 },
  marketing: { limit: 20, windowMs: 60_000 },
  conversations: { limit: 60, windowMs: 60_000 },
  actions: { limit: 30, windowMs: 60_000 },
};

type Bucket = { timestamps: number[] };

const globalStore = globalThis as unknown as {
  __bizpilotAiRateLimits?: Map<string, Bucket>;
};

function store(): Map<string, Bucket> {
  if (!globalStore.__bizpilotAiRateLimits) {
    globalStore.__bizpilotAiRateLimits = new Map();
  }
  return globalStore.__bizpilotAiRateLimits;
}

export function checkAiRateLimit(
  scope: AiRateLimitScope,
  userId: string,
  businessId: string,
): { allowed: boolean; retryAfterSeconds: number; remaining: number } {
  const { limit, windowMs } = LIMITS[scope];
  const now = Date.now();
  const key = `${scope}:${businessId}:${userId}`;
  const buckets = store();
  const bucket = buckets.get(key) ?? { timestamps: [] };
  const cutoff = now - windowMs;
  bucket.timestamps = bucket.timestamps.filter((timestamp) => timestamp > cutoff);

  if (bucket.timestamps.length >= limit) {
    const oldest = bucket.timestamps[0] ?? now;
    const retryAfterSeconds = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
    buckets.set(key, bucket);
    return { allowed: false, retryAfterSeconds, remaining: 0 };
  }

  bucket.timestamps.push(now);
  buckets.set(key, bucket);

  if (buckets.size > 2000) {
    for (const [entryKey, entry] of buckets) {
      if (entry.timestamps.length === 0 || entry.timestamps[entry.timestamps.length - 1] < cutoff) {
        buckets.delete(entryKey);
      }
    }
  }

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: Math.max(0, limit - bucket.timestamps.length),
  };
}
