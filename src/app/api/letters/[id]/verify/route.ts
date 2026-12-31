import { ObjectId } from "mongodb";
import { NextResponse } from "next/server";
import {
  createLetterAccessToken,
  LETTER_ACCESS_COOKIE,
} from "@/lib/letter-access";
import { LETTER_ACCESS_DURATION_SECONDS } from "@/lib/letter-access-token";
import { normalizeName, validName } from "@/lib/name";
import { getDatabase, isObjectId, type LetterRecord } from "@/lib/mongodb";
import { consumeRateLimit } from "@/lib/rate-limit";
import { validSecurityAnswer } from "@/lib/security-answer";
import { verifyPersonalLetterAnswer } from "@/lib/letter-verification";

export const runtime = "nodejs";

const INCORRECT_ANSWER = "That's not quite right. Give it another try.";

function incorrectAnswer() {
  return NextResponse.json(
    { error: INCORRECT_ANSWER },
    { status: 401, headers: { "Cache-Control": "private, no-store" } },
  );
}

export async function POST(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isObjectId(id)) {
    return NextResponse.json({ error: "This letter could not be verified." }, { status: 404 });
  }
  const letterId = id.toLowerCase();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter your answer to continue." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Enter your answer to continue." }, { status: 400 });
  }

  const value = body as Record<string, unknown>;
  if (
    typeof value.firstName !== "string" ||
    typeof value.lastName !== "string" ||
    typeof value.answer !== "string" ||
    value.answer.length > 200
  ) {
    return NextResponse.json({ error: "Enter your answer to continue." }, { status: 400 });
  }
  const normalizedFirst = normalizeName(value.firstName);
  const normalizedLast = normalizeName(value.lastName);
  if (
    !validName(normalizedFirst) ||
    !validName(normalizedLast) ||
    !validSecurityAnswer(value.answer)
  ) {
    return incorrectAnswer();
  }

  try {
    const database = await getDatabase();
    if (!(await consumeRateLimit(database, request, `letter-answer:${letterId}`, 5))) {
      return NextResponse.json(
        { error: "Too many attempts. Please wait a minute before trying again." },
        { status: 429, headers: { "Retry-After": "60", "Cache-Control": "private, no-store" } },
      );
    }

    const letter = await database.collection<LetterRecord>("letters").findOne({
      _id: new ObjectId(letterId),
      published: true,
    }, {
      projection: {
        normalized_first_name: 1,
        normalized_last_name: 1,
        security_enabled: 1,
        security_question: 1,
        security_answer_hash: 1,
      },
    });
    if (
      !(await verifyPersonalLetterAnswer(
        letter,
        normalizedFirst,
        normalizedLast,
        value.answer,
      ))
    ) {
      return incorrectAnswer();
    }

    const response = NextResponse.json(
      { verified: true },
      { headers: { "Cache-Control": "private, no-store" } },
    );
    response.cookies.set(LETTER_ACCESS_COOKIE, createLetterAccessToken(letterId), {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: `/api/letters/${letterId}`,
      maxAge: LETTER_ACCESS_DURATION_SECONDS,
    });
    return response;
  } catch (error) {
    console.error("Letter security verification failed:", error);
    return NextResponse.json(
      { error: "Your answer could not be checked. Please try again." },
      { status: 503, headers: { "Cache-Control": "private, no-store" } },
    );
  }
}
