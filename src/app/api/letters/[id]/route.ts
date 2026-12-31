import { NextResponse } from "next/server";
import { normalizeName, validName } from "@/lib/name";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "This letter is unavailable." }, { status: 404 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "This letter is unavailable." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "This letter is unavailable." }, { status: 400 });
  }

  const { firstName, lastName } = body as Record<string, unknown>;
  if (typeof firstName !== "string" || typeof lastName !== "string") {
    return NextResponse.json({ error: "This letter is unavailable." }, { status: 400 });
  }
  const normalizedFirst = normalizeName(firstName);
  const normalizedLast = normalizeName(lastName);
  if (!validName(normalizedFirst) || !validName(normalizedLast)) {
    return NextResponse.json({ error: "This letter is unavailable." }, { status: 400 });
  }

  try {
    const supabase = getSupabaseAdmin();
    const { data, error } = await supabase.rpc("get_letter_for_recipient", {
      p_id: id,
      p_first_name: normalizedFirst,
      p_last_name: normalizedLast,
    });
    if (error) throw error;
    const letter = Array.isArray(data) ? data[0] : data;
    if (!letter?.content) {
      return NextResponse.json({ error: "This letter is unavailable." }, { status: 404 });
    }

    let audioUrl: string | null = null;
    if (letter.audio_url) {
      const { data: signedAudio, error: audioError } = await supabase.storage
        .from("letter-audio")
        .createSignedUrl(letter.audio_url, 60 * 60);
      if (!audioError) audioUrl = signedAudio.signedUrl;
    }

    const year = Number(letter.new_year);
    return NextResponse.json({
      content: String(letter.content).replaceAll("{{year}}", String(year)),
      signature: letter.signature,
      audioUrl,
      year,
    });
  } catch (error) {
    console.error("Letter retrieval failed:", error);
    return NextResponse.json(
      { error: "Your letter could not be opened. Please try again." },
      { status: 503 },
    );
  }
}
