import { createHmac, timingSafeEqual } from "node:crypto";

export const LETTER_ACCESS_DURATION_SECONDS = 15 * 60;

function signature(letterId: string, expiresAt: number, secret: string) {
  return createHmac("sha256", secret)
    .update(`${letterId}:${expiresAt}`)
    .digest("base64url");
}

export function createLetterAccessToken(
  letterId: string,
  secret: string,
  now = Date.now(),
) {
  const expiresAt = Math.floor(now / 1000) + LETTER_ACCESS_DURATION_SECONDS;
  return `${expiresAt}.${signature(letterId, expiresAt, secret)}`;
}

export function verifyLetterAccessToken(
  token: string | undefined,
  letterId: string,
  secret: string,
  now = Date.now(),
) {
  if (!token) return false;
  const [expiresValue, suppliedSignature, extra] = token.split(".");
  if (extra !== undefined || !/^\d+$/u.test(expiresValue ?? "")) return false;

  const expiresAt = Number(expiresValue);
  const nowSeconds = Math.floor(now / 1000);
  if (
    !Number.isSafeInteger(expiresAt) ||
    expiresAt <= nowSeconds ||
    expiresAt > nowSeconds + LETTER_ACCESS_DURATION_SECONDS
  ) {
    return false;
  }

  const expected = Buffer.from(signature(letterId, expiresAt, secret));
  const supplied = Buffer.from(suppliedSignature ?? "");
  return expected.length === supplied.length && timingSafeEqual(expected, supplied);
}

export function canAccessLetter(
  securityEnabled: boolean,
  token: string | undefined,
  letterId: string,
  secret: string,
  now = Date.now(),
) {
  return !securityEnabled || verifyLetterAccessToken(token, letterId, secret, now);
}
