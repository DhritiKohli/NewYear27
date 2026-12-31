import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getAppSecret } from "@/lib/mongodb";

const AUDIO_URL_DURATION_SECONDS = 60 * 60;

function sign(value: string) {
  return createHmac("sha256", getAppSecret()).update(value).digest("base64url");
}

export function createAudioUrl(fileId: string) {
  const expires = Math.floor(Date.now() / 1000) + AUDIO_URL_DURATION_SECONDS;
  const value = `${fileId}.${expires}`;
  return `/api/audio/${fileId}?expires=${expires}&signature=${sign(value)}`;
}

export function verifyAudioUrl(fileId: string, expiresValue: string | null, supplied: string | null) {
  if (!expiresValue || !supplied || !/^\d+$/u.test(expiresValue)) return false;
  const expires = Number(expiresValue);
  if (!Number.isSafeInteger(expires) || expires <= Math.floor(Date.now() / 1000)) return false;

  const expected = Buffer.from(sign(`${fileId}.${expires}`));
  const actual = Buffer.from(supplied);
  return expected.length === actual.length && timingSafeEqual(expected, actual);
}
