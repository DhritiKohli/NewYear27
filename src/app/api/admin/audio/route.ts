import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";

export const runtime = "nodejs";

const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const audioTypes: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
};

export async function POST(request: Request) {
  const access = await requireAdmin(request);
  if ("response" in access) return access.response;

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const id = form?.get("id");
  const general = form?.get("general") === "true";
  if (!(file instanceof File) || typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Choose an audio file for a letter." }, { status: 400 });
  }

  const extension = file.name.split(".").pop()?.toLowerCase() ?? "";
  const contentType = audioTypes[extension];
  if (!contentType || file.size === 0 || file.size > MAX_AUDIO_BYTES) {
    return NextResponse.json(
      { error: "Choose a non-empty MP3, WAV, or M4A file under 20 MB." },
      { status: 400 },
    );
  }

  const table = general ? "general_letters" : "letters";
  const { data: letter, error: lookupError } = await access.supabase
    .from(table)
    .select("id,audio_url")
    .eq("id", id)
    .maybeSingle();
  if (lookupError || !letter) {
    return NextResponse.json({ error: "The selected letter could not be found." }, { status: 404 });
  }

  const path = `${id}/${randomUUID()}.${extension}`;
  const { error: uploadError } = await access.supabase.storage
    .from("letter-audio")
    .upload(path, await file.arrayBuffer(), { contentType, upsert: false });
  if (uploadError) {
    console.error("Audio upload failed:", uploadError);
    return NextResponse.json({ error: "The recording could not be uploaded." }, { status: 503 });
  }

  const { error: updateError } = await access.supabase
    .from(table)
    .update({ audio_url: path })
    .eq("id", id);
  if (updateError) {
    await access.supabase.storage.from("letter-audio").remove([path]);
    console.error("Audio association failed:", updateError);
    return NextResponse.json({ error: "The recording could not be attached." }, { status: 503 });
  }

  if (letter.audio_url) {
    const { error: removeError } = await access.supabase.storage
      .from("letter-audio")
      .remove([letter.audio_url]);
    if (removeError) console.error("Previous audio cleanup failed:", removeError);
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const access = await requireAdmin(request);
  if ("response" in access) return access.response;

  const body = await request.json().catch(() => null);
  const id = body && typeof body.id === "string" ? body.id : "";
  const general = body?.general === true;
  if (!/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Select a valid letter." }, { status: 400 });
  }
  const table = general ? "general_letters" : "letters";
  const { data: letter, error: lookupError } = await access.supabase
    .from(table)
    .select("audio_url")
    .eq("id", id)
    .maybeSingle();
  if (lookupError || !letter) {
    return NextResponse.json({ error: "The selected letter could not be found." }, { status: 404 });
  }
  const { error: updateError } = await access.supabase
    .from(table)
    .update({ audio_url: null })
    .eq("id", id);
  if (updateError) {
    return NextResponse.json({ error: "The recording could not be removed." }, { status: 503 });
  }
  if (letter.audio_url) {
    const { error: removeError } = await access.supabase.storage
      .from("letter-audio")
      .remove([letter.audio_url]);
    if (removeError) console.error("Audio removal failed:", removeError);
  }
  return NextResponse.json({ ok: true });
}
