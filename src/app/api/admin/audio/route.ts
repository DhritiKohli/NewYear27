import { randomUUID } from "node:crypto";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/admin-auth";
import {
  deleteAudioFile,
  getAudioBucket,
  getDatabase,
  isObjectId,
  type GeneralLetterRecord,
  type LetterRecord,
} from "@/lib/mongodb";

export const runtime = "nodejs";

const MAX_AUDIO_BYTES = 20 * 1024 * 1024;
const audioTypes: Record<string, string> = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  m4a: "audio/mp4",
};

async function findLetterAudio(id: string, general: boolean) {
  const database = await getDatabase();
  return general
    ? database
        .collection<GeneralLetterRecord>("general_letters")
        .findOne({ _id: "general" }, { projection: { audio_url: 1 } })
    : database
        .collection<LetterRecord>("letters")
        .findOne({ _id: new ObjectId(id) }, { projection: { audio_url: 1 } });
}

async function setLetterAudio(id: string, general: boolean, audioUrl: string | null) {
  const database = await getDatabase();
  return general
    ? database
        .collection<GeneralLetterRecord>("general_letters")
        .updateOne({ _id: "general" }, { $set: { audio_url: audioUrl, updated_at: new Date() } })
    : database
        .collection<LetterRecord>("letters")
        .updateOne(
          { _id: new ObjectId(id) },
          { $set: { audio_url: audioUrl, updated_at: new Date() } },
        );
}

export async function POST(request: Request) {
  const access = await requireAdmin(request);
  if ("response" in access) return access.response;

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  const id = form?.get("id");
  const general = form?.get("general") === "true";
  if (
    !(file instanceof File) ||
    typeof id !== "string" ||
    (general ? id !== "general" : !isObjectId(id))
  ) {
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

  let uploadedId: string | null = null;
  try {
    const letter = await findLetterAudio(id, general);
    if (!letter) {
      return NextResponse.json({ error: "The selected letter could not be found." }, { status: 404 });
    }

    const bucket = await getAudioBucket();
    const upload = bucket.openUploadStream(`${id}/${randomUUID()}.${extension}`, {
      metadata: { contentType },
    });
    const contents = Buffer.from(await file.arrayBuffer());
    await new Promise<void>((resolve, reject) => {
      upload.once("error", reject);
      upload.once("finish", resolve);
      upload.end(contents);
    });
    uploadedId = upload.id.toString();

    const result = await setLetterAudio(id, general, uploadedId);
    if (!result.matchedCount) {
      await deleteAudioFile(uploadedId);
      return NextResponse.json({ error: "The selected letter could not be found." }, { status: 404 });
    }
    const previousAudio = letter.audio_url;
    uploadedId = null;
    if (typeof previousAudio === "string") {
      try {
        await deleteAudioFile(previousAudio);
      } catch (error) {
        console.error("Previous audio cleanup failed:", error);
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    if (uploadedId) {
      try {
        await deleteAudioFile(uploadedId);
      } catch (cleanupError) {
        console.error("Failed audio upload cleanup:", cleanupError);
      }
    }
    console.error("Audio upload failed:", error);
    return NextResponse.json({ error: "The recording could not be uploaded." }, { status: 503 });
  }
}

export async function DELETE(request: Request) {
  const access = await requireAdmin(request);
  if ("response" in access) return access.response;

  const body = await request.json().catch(() => null);
  const id = body && typeof body.id === "string" ? body.id : "";
  const general = body?.general === true;
  if (general ? id !== "general" : !isObjectId(id)) {
    return NextResponse.json({ error: "Select a valid letter." }, { status: 400 });
  }

  try {
    const letter = await findLetterAudio(id, general);
    if (!letter) {
      return NextResponse.json({ error: "The selected letter could not be found." }, { status: 404 });
    }
    const result = await setLetterAudio(id, general, null);
    if (!result.matchedCount) {
      return NextResponse.json({ error: "The selected letter could not be found." }, { status: 404 });
    }
    if (typeof letter.audio_url === "string") {
      try {
        await deleteAudioFile(letter.audio_url);
      } catch (error) {
        console.error("Audio cleanup failed:", error);
      }
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Audio removal failed:", error);
    return NextResponse.json({ error: "The recording could not be removed." }, { status: 503 });
  }
}
