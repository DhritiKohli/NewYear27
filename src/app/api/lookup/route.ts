import { NextResponse } from "next/server";
import { displayName, normalizeName, validName } from "@/lib/name";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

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
    const supabase = getSupabaseAdmin();
    const forwarded = request.headers.get("x-forwarded-for");
    const clientIp =
      request.headers.get("x-real-ip") ??
      forwarded?.split(",")[0]?.trim() ??
      "unknown";
    const { data: allowed, error: limitError } = await supabase.rpc(
      "consume_lookup_rate_limit",
      { p_client_ip: clientIp },
    );
    if (limitError) throw limitError;
    if (!allowed) {
      return NextResponse.json(
        { error: "Please wait a moment before trying again." },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    }

    const { data, error } = await supabase.rpc("lookup_letter", {
      p_first_name: normalizedFirst,
      p_last_name: normalizedLast,
    });
    if (error) throw error;
    const result = Array.isArray(data) ? data[0] : data;
    if (!result?.id || !result?.new_year) {
      throw new Error("The general letter or site year has not been configured.");
    }

    return NextResponse.json({
      id: result.id,
      firstName: displayName(firstName),
      year: result.new_year,
    });
  } catch (error) {
    console.error("Letter lookup failed:", error);
    return NextResponse.json(
      { error: "Your letter service is not ready yet. Please try again soon." },
      { status: 503 },
    );
  }
}
