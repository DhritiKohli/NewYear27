import "server-only";
import { getAppSecret } from "@/lib/mongodb";
import {
  canAccessLetter,
  createLetterAccessToken as signLetterAccessToken,
} from "@/lib/letter-access-token";

export const LETTER_ACCESS_COOKIE = "letter_access";

export function createLetterAccessToken(letterId: string) {
  return signLetterAccessToken(letterId, getAppSecret());
}

export function letterAccessGranted(
  request: Request,
  letterId: string,
  securityEnabled: boolean,
) {
  if (!securityEnabled) return true;

  const cookiePrefix = `${LETTER_ACCESS_COOKIE}=`;
  const token = request.headers
    .get("cookie")
    ?.split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(cookiePrefix))
    ?.slice(cookiePrefix.length);
  return canAccessLetter(true, token, letterId, getAppSecret());
}
