import { MongoServerError, ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { createAudioUrl } from "@/lib/audio-url";
import { requireAdmin } from "@/lib/admin-auth";
import { normalizeName, validName } from "@/lib/name";
import {
  hashSecurityAnswer,
  normalizeSecurityAnswer,
  validSecurityAnswer,
} from "@/lib/security-answer";
import {
  deleteAudioFile,
  getDatabase,
  isObjectId,
  type GeneralLetterRecord,
  type LetterRecord,
  type SiteSettingsRecord,
} from "@/lib/mongodb";

export const runtime = "nodejs";

function validLetter(
  value: unknown,
): value is {
  first_name: string;
  last_name: string;
  content: string;
  signature: string;
  published?: boolean;
} {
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

function serializeLetter(letter: LetterRecord) {
  return {
    id: letter._id.toString(),
    first_name: letter.first_name,
    last_name: letter.last_name,
    content: letter.content,
    signature: letter.signature,
    audio_url: letter.audio_url,
    published: letter.published,
    security_enabled: letter.security_enabled === true,
    security_question: letter.security_question ?? "",
    security_answer_configured: Boolean(letter.security_answer_hash),
    updated_at: letter.updated_at,
  };
}

function duplicateName(error: unknown) {
  return error instanceof MongoServerError && error.code === 11000;
}

export async function GET(request: Request) {
  const access = await requireAdmin(request);
  if ("response" in access) return access.response;

  try {
    const database = await getDatabase();
    const { searchParams } = new URL(request.url);
    const page = Math.max(0, Number.parseInt(searchParams.get("page") ?? "0", 10) || 0);
    const search = normalizeName(searchParams.get("q") ?? "");
    const escapedSearch = search.replace(/[.*+?^${}()|[\]\\]/gu, "\\$&");
    const filter = search
      ? {
          $or: [
            { normalized_first_name: { $regex: escapedSearch, $options: "i" } },
            { normalized_last_name: { $regex: escapedSearch, $options: "i" } },
          ],
        }
      : {};
    const collection = database.collection<LetterRecord>("letters");
    const [records, count, general, settings] = await Promise.all([
      collection
        .find(filter)
        .sort({ last_name: 1, first_name: 1 })
        .skip(page * 50)
        .limit(50)
        .toArray(),
      collection.countDocuments(filter),
      database.collection<GeneralLetterRecord>("general_letters").findOne({ _id: "general" }),
      database.collection<SiteSettingsRecord>("site_settings").findOne({ _id: "site" }),
    ]);
    if (!general || !settings || !Number.isInteger(settings.new_year)) {
      throw new Error("General letter settings have not been initialized.");
    }

    return NextResponse.json({
      letters: records.map(serializeLetter),
      count,
      page,
      general: {
        id: general._id,
        content: general.content,
        signature: general.signature,
        audio_url: general.audio_url,
        updated_at: general.updated_at,
      },
      generalAudioUrl: general.audio_url ? createAudioUrl(general.audio_url) : null,
      year: settings.new_year,
    });
  } catch (error) {
    console.error("Admin letter list failed:", error);
    return NextResponse.json({ error: "Letters and settings could not be loaded." }, { status: 503 });
  }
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
  const value = body as Record<string, unknown>;
  if (value.security_enabled !== undefined && typeof value.security_enabled !== "boolean") {
    return NextResponse.json({ error: "Choose whether to protect this letter." }, { status: 400 });
  }
  if (
    value.security_question !== undefined &&
    (typeof value.security_question !== "string" || value.security_question.length > 300)
  ) {
    return NextResponse.json({ error: "The security question must be 300 characters or fewer." }, { status: 400 });
  }
  const securityEnabled = value.security_enabled !== false;
  const securityQuestion =
    typeof value.security_question === "string" ? value.security_question.trim() : "";
  const securityAnswer =
    typeof value.security_answer === "string" ? value.security_answer : "";
  if (
    securityEnabled &&
    (!securityQuestion ||
      securityQuestion.length > 300 ||
      !validSecurityAnswer(securityAnswer))
  ) {
    return NextResponse.json(
      { error: "Enter a security question and answer to protect this letter." },
      { status: 400 },
    );
  }

  try {
    const database = await getDatabase();
    const now = new Date();
    const record: LetterRecord = {
      _id: new ObjectId(),
      first_name: body.first_name.trim().replace(/\s+/gu, " "),
      last_name: body.last_name.trim().replace(/\s+/gu, " "),
      normalized_first_name: normalizeName(body.first_name),
      normalized_last_name: normalizeName(body.last_name),
      content: body.content,
      signature: body.signature.trim(),
      audio_url: null,
      published: body.published !== false,
      security_enabled: securityEnabled,
      security_question: securityEnabled ? securityQuestion : null,
      security_answer_hash: securityEnabled ? await hashSecurityAnswer(securityAnswer) : null,
      created_at: now,
      updated_at: now,
    };
    const result = await database.collection<LetterRecord>("letters").insertOne(record);
    return NextResponse.json(
      {
        letter: {
          id: result.insertedId.toString(),
          first_name: record.first_name,
          last_name: record.last_name,
          content: record.content,
          signature: record.signature,
          audio_url: record.audio_url,
          published: record.published,
          security_enabled: record.security_enabled,
          security_question: record.security_question,
          security_answer_configured: Boolean(record.security_answer_hash),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    if (duplicateName(error)) {
      return NextResponse.json({ error: "A letter already exists for this name." }, { status: 409 });
    }
    console.error("Admin letter create failed:", error);
    return NextResponse.json({ error: "The letter could not be saved." }, { status: 503 });
  }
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
  if (typeof value.id !== "string" || !isObjectId(value.id)) {
    return NextResponse.json({ error: "Select a valid letter." }, { status: 400 });
  }
  if (value.security_enabled !== undefined && typeof value.security_enabled !== "boolean") {
    return NextResponse.json({ error: "Choose whether to protect this letter." }, { status: 400 });
  }
  if (
    value.security_question !== undefined &&
    (typeof value.security_question !== "string" || value.security_question.length > 300)
  ) {
    return NextResponse.json({ error: "The security question must be 300 characters or fewer." }, { status: 400 });
  }
  const answerSupplied =
    typeof value.security_answer === "string" &&
    value.security_answer.length <= 200 &&
    normalizeSecurityAnswer(value.security_answer).length > 0;
  if (
    value.security_answer !== undefined &&
    (typeof value.security_answer !== "string" ||
      value.security_answer.length > 200 ||
      (answerSupplied && !validSecurityAnswer(value.security_answer)))
  ) {
    return NextResponse.json({ error: "The security answer must be 200 characters or fewer." }, { status: 400 });
  }

  const update: Partial<Omit<LetterRecord, "_id" | "created_at">> = { updated_at: new Date() };
  let changed = false;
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
    changed = true;
  }
  if (value.content !== undefined) {
    if (typeof value.content !== "string" || !value.content.trim() || value.content.length > 20000) {
      return NextResponse.json({ error: "Enter a letter of 20,000 characters or fewer." }, { status: 400 });
    }
    update.content = value.content;
    changed = true;
  }
  if (value.signature !== undefined) {
    if (typeof value.signature !== "string" || value.signature.length > 200) {
      return NextResponse.json({ error: "The signature must be 200 characters or fewer." }, { status: 400 });
    }
    update.signature = value.signature.trim();
    changed = true;
  }
  if (typeof value.published === "boolean") {
    update.published = value.published;
    changed = true;
  }

  try {
    const collection = (await getDatabase()).collection<LetterRecord>("letters");
    const current = await collection.findOne({ _id: new ObjectId(value.id) });
    if (!current) {
      return NextResponse.json({ error: "The selected letter could not be found." }, { status: 404 });
    }

    const securityTouched =
      value.security_enabled !== undefined ||
      value.security_question !== undefined ||
      value.security_answer !== undefined;
    if (securityTouched) {
      const securityEnabled =
        typeof value.security_enabled === "boolean"
          ? value.security_enabled
          : current.security_enabled === true;
      const question =
        typeof value.security_question === "string"
          ? value.security_question.trim()
          : current.security_question ?? "";
      const currentAnswerHash = current.security_answer_hash ?? null;
      if (
        securityEnabled &&
        (!question || (!currentAnswerHash && !answerSupplied))
      ) {
        return NextResponse.json(
          { error: "Enter a security question and answer to protect this letter." },
          { status: 400 },
        );
      }

      if (value.security_enabled !== undefined && current.security_enabled !== securityEnabled) {
        update.security_enabled = securityEnabled;
        changed = true;
      }
      if (
        value.security_question !== undefined &&
        (current.security_question ?? null) !== (question || null)
      ) {
        update.security_question = question || null;
        changed = true;
      }
      if (answerSupplied && typeof value.security_answer === "string") {
        update.security_answer_hash = await hashSecurityAnswer(value.security_answer);
        changed = true;
      }
    }

    if (!changed) {
      return NextResponse.json({ error: "There are no changes to save." }, { status: 400 });
    }

    const result = await collection.updateOne(
      { _id: new ObjectId(value.id) },
      { $set: update },
    );
    if (!result.matchedCount) {
      return NextResponse.json({ error: "The selected letter could not be found." }, { status: 404 });
    }
  } catch (error) {
    if (duplicateName(error)) {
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
  if (typeof id !== "string" || !isObjectId(id)) {
    return NextResponse.json({ error: "Select a valid letter." }, { status: 400 });
  }

  try {
    const collection = (await getDatabase()).collection<LetterRecord>("letters");
    const letter = await collection.findOne({ _id: new ObjectId(id) }, { projection: { audio_url: 1 } });
    if (!letter) {
      return NextResponse.json({ error: "The selected letter could not be found." }, { status: 404 });
    }
    await collection.deleteOne({ _id: new ObjectId(id) });
    if (letter.audio_url) {
      try {
        await deleteAudioFile(letter.audio_url);
      } catch (error) {
        console.error("Deleted-letter audio cleanup failed:", error);
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Admin letter delete failed:", error);
    return NextResponse.json({ error: "The letter could not be deleted." }, { status: 503 });
  }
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

  try {
    const database = await getDatabase();
    const now = new Date();
    await Promise.all([
      database.collection<GeneralLetterRecord>("general_letters").updateOne(
        { _id: "general" },
        { $set: { content: value.content, signature: value.signature.trim(), updated_at: now } },
      ),
      database.collection<SiteSettingsRecord>("site_settings").updateOne(
        { _id: "site" },
        { $set: { new_year: Number(value.year), updated_at: now } },
      ),
    ]);
  } catch (error) {
    console.error("General letter update failed:", error);
    return NextResponse.json({ error: "The general letter could not be saved." }, { status: 503 });
  }
  return NextResponse.json({ ok: true });
}
