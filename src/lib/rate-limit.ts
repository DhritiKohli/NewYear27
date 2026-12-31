import "server-only";
import { createHash } from "node:crypto";
import { MongoServerError, type Db } from "mongodb";
import type { LookupRateLimitRecord } from "@/lib/mongodb";

const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_TTL_MS = 2 * 24 * 60 * 60_000;

export async function consumeRateLimit(
  database: Db,
  request: Request,
  namespace: string,
  maximumRequests: number,
) {
  const forwarded = request.headers.get("x-forwarded-for");
  const clientIp =
    request.headers.get("x-real-ip") ??
    forwarded?.split(",")[0]?.trim() ??
    "unknown";
  const minute = Math.floor(Date.now() / RATE_LIMIT_WINDOW_MS) * RATE_LIMIT_WINDOW_MS;
  const key = createHash("sha256").update(`${namespace}:${clientIp}`).digest("hex");
  const rateLimitId = `${key}:${minute}`;
  const collection = database.collection<LookupRateLimitRecord>("lookup_rate_limits");
  let rateLimit;

  try {
    rateLimit = await collection.findOneAndUpdate(
      { _id: rateLimitId },
      {
        $inc: { request_count: 1 },
        $setOnInsert: { expires_at: new Date(minute + RATE_LIMIT_TTL_MS) },
      },
      { upsert: true, returnDocument: "after", includeResultMetadata: true },
    );
  } catch (error) {
    if (!(error instanceof MongoServerError && error.code === 11000)) throw error;
    rateLimit = await collection.findOneAndUpdate(
      { _id: rateLimitId },
      { $inc: { request_count: 1 } },
      { returnDocument: "after", includeResultMetadata: true },
    );
  }

  return Boolean(rateLimit?.value && rateLimit.value.request_count <= maximumRequests);
}
