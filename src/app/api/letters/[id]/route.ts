import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { createAudioUrl } from "@/lib/audio-url";
import { letterAccessGranted } from "@/lib/letter-access";
import { normalizeName, validName } from "@/lib/name";
import {
  getDatabase,
  isObjectId,
  type GeneralLetterRecord,
  type LetterRecord,
  type SiteSettingsRecord,
} from "@/lib/mongodb";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (id !== "general" && !isObjectId(id)) {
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
    const database = await getDatabase();
    const [letter, settings] = await Promise.all([
      id === "general"
        ? database.collection<GeneralLetterRecord>("general_letters").findOne({ _id: "general" })
        : database.collection<LetterRecord>("letters").findOne({
            _id: new ObjectId(id),
            published: true,
            normalized_first_name: normalizedFirst,
            normalized_last_name: normalizedLast,
          }),
      database
        .collection<SiteSettingsRecord>("site_settings")
        .findOne({ _id: "site" }, { projection: { new_year: 1 } }),
    ]);
    const securityEnabled =
      letter !== null &&
      "security_enabled" in letter &&
      letter.security_enabled === true;
    if (letter && !letterAccessGranted(request, id.toLowerCase(), securityEnabled)) {
      return NextResponse.json(
        { error: "Answer the security question before opening this letter." },
        { status: 403, headers: { "Cache-Control": "private, no-store" } },
      );
    }
    if (!letter?.content || !settings || !Number.isInteger(settings.new_year)) {
      return NextResponse.json({ error: "This letter is unavailable." }, { status: 404 });
    }

    const year = Number(settings.new_year);
    return NextResponse.json(
      {
        content: String(letter.content).replaceAll("{{year}}", String(year)),
        signature: letter.signature,
        audioUrl: typeof letter.audio_url === "string" ? createAudioUrl(letter.audio_url) : null,
        year,
      },
      { headers: { "Cache-Control": "private, no-store" } },
    );
  } catch (error) {
    console.error("Letter retrieval failed:", error);
    return NextResponse.json(
      { error: "Your letter could not be opened. Please try again." },
      { status: 503 },
    );
  }
}
