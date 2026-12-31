import { Readable } from "node:stream";
import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import { verifyAudioUrl } from "@/lib/audio-url";
import { getAudioBucket, isObjectId } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const url = new URL(request.url);
  if (!isObjectId(id) || !verifyAudioUrl(id, url.searchParams.get("expires"), url.searchParams.get("signature"))) {
    return NextResponse.json({ error: "This recording is unavailable." }, { status: 404 });
  }

  try {
    const bucket = await getAudioBucket();
    const file = await bucket.find({ _id: new ObjectId(id) }).next();
    if (!file) {
      return NextResponse.json({ error: "This recording is unavailable." }, { status: 404 });
    }

    const headers = new Headers({
      "Accept-Ranges": "bytes",
      "Cache-Control": "private, max-age=300",
      "Content-Type": file.metadata?.contentType ?? "application/octet-stream",
      "Content-Disposition": "inline",
    });
    const range = request.headers.get("range");
    let start = 0;
    let end = file.length - 1;
    let status = 200;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/u.exec(range);
      if (!match || (!match[1] && !match[2])) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${file.length}` } });
      }
      if (match[1]) {
        start = Number(match[1]);
        if (match[2]) end = Number(match[2]);
      } else {
        const suffixLength = Number(match[2]);
        start = Math.max(0, file.length - suffixLength);
      }
      if (start > end || start >= file.length) {
        return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${file.length}` } });
      }
      end = Math.min(end, file.length - 1);
      status = 206;
      headers.set("Content-Range", `bytes ${start}-${end}/${file.length}`);
    }

    headers.set("Content-Length", String(end - start + 1));
    const stream = bucket.openDownloadStream(new ObjectId(id), { start, end: end + 1 });
    return new Response(Readable.toWeb(stream) as ReadableStream, { status, headers });
  } catch (error) {
    console.error("Audio playback failed:", error);
    return NextResponse.json({ error: "This recording could not be played." }, { status: 503 });
  }
}
