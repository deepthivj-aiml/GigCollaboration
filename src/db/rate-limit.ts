import { sql } from 'drizzle-orm';
import { db } from './index.ts';
import { rateLimits } from './schema.ts';

export async function checkRateLimit(
  key: string,
  maxRequests: number,
  windowSeconds: number,
): Promise<{ allowed: boolean; retryAfterSeconds: number }> {
  try {
    const now = new Date();
    const cutoff = new Date(now.getTime() - windowSeconds * 1000);

    const rows = await db
      .insert(rateLimits)
      .values({ key, count: 1, windowStart: now })
      .onConflictDoUpdate({
        target: rateLimits.key,
        set: {
          count: sql`CASE WHEN ${rateLimits.windowStart} < ${cutoff} THEN 1 ELSE ${rateLimits.count} + 1 END`,
          windowStart: sql`CASE WHEN ${rateLimits.windowStart} < ${cutoff} THEN ${now} ELSE ${rateLimits.windowStart} END`,
        },
      })
      .returning();

    const row = rows[0];
    if (row && row.count > maxRequests) {
      const elapsedSec = Math.floor((now.getTime() - row.windowStart.getTime()) / 1000);
      const retryAfterSeconds = Math.max(1, windowSeconds - elapsedSec);
      return { allowed: false, retryAfterSeconds };
    }
    return { allowed: true, retryAfterSeconds: 0 };
  } catch (error) {
    console.error('Rate limit check failed:', error);
    // Fail open on transient DB errors rather than locking out users, while logging
    return { allowed: true, retryAfterSeconds: 0 };
  }
}
