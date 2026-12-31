import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { displayName, normalizeName, validName } from "@/lib/name";
import {
  getDatabase,
  type GeneralLetterRecord,
  type LookupRateLimitRecord,
  type SiteSettingsRecord,
} from "@/lib/mongodb";

export const runtime = "nodejs";

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter your first and last name." }, { status: 400 });
  }

  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Enter your first and last name." }, { status: 400 });
  }

  const { firstName, lastName } = body as Record<string, unknown>;
  if (typeof firstName !== "string" || typeof lastName !== "string") {
    return NextResponse.json({ error: "Enter your first and last name." }, { status: 400 });
  }

  const normalizedFirst = normalizeName(firstName);
  const normalizedLast = normalizeName(lastName);
  if (!validName(normalizedFirst) || !validName(normalizedLast)) {
    return NextResponse.json({ error: "Enter a valid first and last name." }, { status: 400 });
  }

  try {
    const database = await getDatabase();
    const forwarded = request.headers.get("x-forwarded-for");
    const clientIp =
      request.headers.get("x-real-ip") ??
      forwarded?.split(",")[0]?.trim() ??
      "unknown";
    const minute = Math.floor(Date.now() / 60_000) * 60_000;
    const key = createHash("sha256").update(clientIp).digest("hex");
    const rateLimitId = `${key}:${minute}`;
    let rateLimit;
    try {
      rateLimit = await database.collection<LookupRateLimitRecord>("lookup_rate_limits").findOneAndUpdate(
        { _id: rateLimitId },
        {
          $inc: { request_count: 1 },
          $setOnInsert: { expires_at: new Date(minute + 2 * 24 * 60 * 60_000) },
        },
        { upsert: true, returnDocument: "after", includeResultMetadata: true },
      );
    } catch (error) {
      if (!(error && typeof error === "object" && "code" in error && error.code === 11000)) {
        throw error;
      }
      rateLimit = await database.collection<LookupRateLimitRecord>("lookup_rate_limits").findOneAndUpdate(
        { _id: rateLimitId },
        { $inc: { request_count: 1 } },
        { returnDocument: "after", includeResultMetadata: true },
      );
    }
    if (!rateLimit?.value || rateLimit.value.request_count > 10) {
      return NextResponse.json(
        { error: "Please wait a moment before trying again." },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    }

    const [letter, general, settings] = await Promise.all([
      database.collection("letters").findOne(
        {
          published: true,
          normalized_first_name: normalizedFirst,
          normalized_last_name: normalizedLast,
        },
        { projection: { _id: 1 } },
      ),
      database
        .collection<GeneralLetterRecord>("general_letters")
        .findOne({ _id: "general" }, { projection: { _id: 1 } }),
      database
        .collection<SiteSettingsRecord>("site_settings")
        .findOne({ _id: "site" }, { projection: { new_year: 1 } }),
    ]);
    if (!general || !settings || !Number.isInteger(settings.new_year)) {
      throw new Error("The general letter or site year has not been configured.");
    }

    return NextResponse.json({
      id: letter?._id.toString() ?? "general",
      firstName: displayName(firstName),
      year: settings.new_year,
    });
  } catch (error) {
    console.error("Letter lookup failed:", error);
    return NextResponse.json(
      { error: "Your letter service is not ready yet. Please try again soon." },
      { status: 503 },
    );
  }
}
