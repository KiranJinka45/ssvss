/**
 * Lightweight sliding-window rate limiter for Next.js API routes.
 * Protects auth, OTP, and lead endpoints against brute-force & spam.
 */

import { NextRequest } from "next/server";

interface RateRecord {
  count: number;
  resetAt: number;
}

const globalForRate = globalThis as unknown as {
  ssvssRateStore?: Map<string, RateRecord>;
};

const rateStore: Map<string, RateRecord> =
  globalForRate.ssvssRateStore ?? new Map<string, RateRecord>();
globalForRate.ssvssRateStore = rateStore;

export function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) {
    return forwarded.split(",")[0].trim();
  }
  return req.headers.get("x-real-ip") || "unknown";
}

export function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number
): { allowed: boolean; retryAfterSeconds: number } {
  const now = Date.now();

  // Opportunistic cleanup when map grows
  if (rateStore.size > 500) {
    for (const [k, rec] of rateStore.entries()) {
      if (rec.resetAt <= now) {
        rateStore.delete(k);
      }
    }
  }

  const existing = rateStore.get(key);
  if (!existing || existing.resetAt <= now) {
    rateStore.set(key, { count: 1, resetAt: now + windowMs });
    return { allowed: true, retryAfterSeconds: 0 };
  }

  if (existing.count >= limit) {
    const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    return { allowed: false, retryAfterSeconds };
  }

  existing.count += 1;
  return { allowed: true, retryAfterSeconds: 0 };
}
