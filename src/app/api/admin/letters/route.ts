import { NextResponse } from "next/server";
import { normalizeName, validName } from "@/lib/name";
import { requireAdmin } from "@/lib/admin-auth";

export const runtime = "nodejs";

function validLetter(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== "object") return false;
  const item = value as Record<string, unknown>;
  return (
    typeof item.first_name === "string" &&
    typeof item.last_name === "string" &&
    typeof item.content === "string" &&
    typeof item.signature === "string" &&
    validName(normalizeName(item.first_name)) &&
    validName(normalizeName(item.last_name)) &&
    item.content.trim().length > 0 &&
    item.content.length <= 20000 &&
    item.signature.length <= 200
  );
}

export async function GET(request: Request) {
  const access = await requireAdmin(request);
  if ("response" in access) return access.response;

  const { searchParams } = new URL(request.url);
  const page = Math.max(0, Number.parseInt(searchParams.get("page") ?? "0", 10) || 0);
  const search = normalizeName(searchParams.get("q") ?? "");
  const start = page * 50;
  const columns = "id,first_name,last_name,content,signature,audio_url,published,updated_at";
  let letters: Array<Record<string, unknown>>;
  let count: number | null;
  if (search) {
    const pattern = `%${search.replace(/[\\%_]/gu, "\\$&")}%`;
    const [firstNames, lastNames] = await Promise.all([
      access.supabase.from("letters").select(columns).ilike("normalized_first_name", pattern).limit(1000),
      access.supabase.from("letters").select(columns).ilike("normalized_last_name", pattern).limit(1000),
    ]);
    if (firstNames.error || lastNames.error) {
      console.error("Admin letter search failed:", firstNames.error ?? lastNames.error);
      return NextResponse.json({ error: "Letters could not be searched." }, { status: 503 });
    }
    const matches = new Map(
      [...(firstNames.data ?? []), ...(lastNames.data ?? [])].map((letter) => [letter.id, letter]),
    );
    const sorted = [...matches.values()].sort(
      (first, second) =>
        String(first.last_name).localeCompare(String(second.last_name)) ||
        String(first.first_name).localeCompare(String(second.first_name)),
    );
    count = sorted.length;
    letters = sorted.slice(start, start + 50);
  } else {
    const { data, error, count: total } = await access.supabase
      .from("letters")
      .select(columns, { count: "exact" })
      .order("last_name")
      .order("first_name")
      .range(start, start + 49);
    if (error) {
      console.error("Admin letter list failed:", error);
      return NextResponse.json({ error: "Letters could not be loaded." }, { status: 503 });
    }
    letters = data ?? [];
    count = total;
  }
  const [{ data: general, error: generalError }, { data: settings, error: settingsError }] =
    await Promise.all([
      access.supabase
        .from("general_letters")
        .select("id,content,signature,audio_url,updated_at")
        .eq("singleton", true)
        .single(),
      access.supabase.from("site_settings").select("new_year").eq("singleton", true).single(),
    ]);
  if (generalError || settingsError) {
    return NextResponse.json({ error: "General letter settings could not be loaded." }, { status: 503 });
  }

  let generalAudioUrl: string | null = null;
  if (general.audio_url) {
    const { data: audio } = await access.supabase.storage
      .from("letter-audio")
      .createSignedUrl(general.audio_url, 60 * 60);
    generalAudioUrl = audio?.signedUrl ?? null;
  }

  return NextResponse.json({
    letters,
    count,
    page,
    general,
    generalAudioUrl,
    year: settings.new_year,
  });
}

export async function POST(request: Request) {
  const access = await requireAdmin(request);
  if ("response" in access) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter the letter details." }, { status: 400 });
  }
  if (!validLetter(body)) {
    return NextResponse.json({ error: "Check the name, letter, and signature fields." }, { status: 400 });
  }

  const value = body as Record<string, string>;
  const { data, error } = await access.supabase
    .from("letters")
    .insert({
      first_name: value.first_name.trim().replace(/\s+/gu, " "),
      last_name: value.last_name.trim().replace(/\s+/gu, " "),
      normalized_first_name: normalizeName(value.first_name),
      normalized_last_name: normalizeName(value.last_name),
      content: value.content,
      signature: value.signature.trim(),
      published: body.published !== false,
    })
    .select("id,first_name,last_name,content,signature,audio_url,published")
    .single();
  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "A letter already exists for this name." }, { status: 409 });
    }
    console.error("Admin letter create failed:", error);
    return NextResponse.json({ error: "The letter could not be saved." }, { status: 503 });
  }
  return NextResponse.json({ letter: data }, { status: 201 });
}

export async function PATCH(request: Request) {
  const access = await requireAdmin(request);
  if ("response" in access) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter the letter details." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Enter the letter details." }, { status: 400 });
  }
  const value = body as Record<string, unknown>;
  if (typeof value.id !== "string" || !/^[0-9a-f-]{36}$/i.test(value.id)) {
    return NextResponse.json({ error: "Select a valid letter." }, { status: 400 });
  }
  const update: Record<string, string | boolean> = {};
  if (value.first_name !== undefined || value.last_name !== undefined) {
    if (
      typeof value.first_name !== "string" ||
      typeof value.last_name !== "string" ||
      !validName(normalizeName(value.first_name)) ||
      !validName(normalizeName(value.last_name))
    ) {
      return NextResponse.json({ error: "Enter a valid first and last name." }, { status: 400 });
    }
    update.first_name = value.first_name.trim().replace(/\s+/gu, " ");
    update.last_name = value.last_name.trim().replace(/\s+/gu, " ");
    update.normalized_first_name = normalizeName(value.first_name);
    update.normalized_last_name = normalizeName(value.last_name);
  }
  if (value.content !== undefined) {
    if (typeof value.content !== "string" || !value.content.trim() || value.content.length > 20000) {
      return NextResponse.json({ error: "Enter a letter of 20,000 characters or fewer." }, { status: 400 });
    }
    update.content = value.content;
  }
  if (value.signature !== undefined) {
    if (typeof value.signature !== "string" || value.signature.length > 200) {
      return NextResponse.json({ error: "The signature must be 200 characters or fewer." }, { status: 400 });
    }
    update.signature = value.signature.trim();
  }
  if (typeof value.published === "boolean") update.published = value.published;
  if (Object.keys(update).length === 0) {
    return NextResponse.json({ error: "There are no changes to save." }, { status: 400 });
  }

  const { error } = await access.supabase.from("letters").update(update).eq("id", value.id);
  if (error) {
    if (error.code === "23505") {
      return NextResponse.json({ error: "A letter already exists for this name." }, { status: 409 });
    }
    console.error("Admin letter update failed:", error);
    return NextResponse.json({ error: "The letter could not be saved." }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}

export async function DELETE(request: Request) {
  const access = await requireAdmin(request);
  if ("response" in access) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Select a letter to delete." }, { status: 400 });
  }
  const id = body && typeof body === "object" ? (body as Record<string, unknown>).id : null;
  if (typeof id !== "string" || !/^[0-9a-f-]{36}$/i.test(id)) {
    return NextResponse.json({ error: "Select a valid letter." }, { status: 400 });
  }

  const { data: letter, error: lookupError } = await access.supabase
    .from("letters")
    .select("audio_url")
    .eq("id", id)
    .maybeSingle();
  if (lookupError || !letter) {
    return NextResponse.json({ error: "The selected letter could not be found." }, { status: 404 });
  }
  const { error: deleteError } = await access.supabase.from("letters").delete().eq("id", id);
  if (deleteError) {
    console.error("Admin letter delete failed:", deleteError);
    return NextResponse.json({ error: "The letter could not be deleted." }, { status: 503 });
  }
  if (letter.audio_url) {
    const { error: audioError } = await access.supabase.storage
      .from("letter-audio")
      .remove([letter.audio_url]);
    if (audioError) console.error("Deleted-letter audio cleanup failed:", audioError);
  }
  return NextResponse.json({ ok: true });
}

export async function PUT(request: Request) {
  const access = await requireAdmin(request);
  if ("response" in access) return access.response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter the general letter details." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Enter the general letter details." }, { status: 400 });
  }
  const value = body as Record<string, unknown>;
  if (
    typeof value.content !== "string" ||
    !value.content.trim() ||
    value.content.length > 20000 ||
    typeof value.signature !== "string" ||
    value.signature.length > 200 ||
    !Number.isInteger(value.year) ||
    Number(value.year) < 2027 ||
    Number(value.year) > 9999
  ) {
    return NextResponse.json({ error: "Check the general letter and year fields." }, { status: 400 });
  }

  const [{ error: letterError }, { error: yearError }] = await Promise.all([
    access.supabase
      .from("general_letters")
      .update({ content: value.content, signature: value.signature.trim() })
      .eq("singleton", true),
    access.supabase.from("site_settings").update({ new_year: value.year }).eq("singleton", true),
  ]);
  if (letterError || yearError) {
    console.error("General letter update failed:", letterError ?? yearError);
    return NextResponse.json({ error: "The general letter could not be saved." }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
