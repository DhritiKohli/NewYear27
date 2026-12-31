import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canAccessLetter,
  createLetterAccessToken,
  LETTER_ACCESS_DURATION_SECONDS,
  verifyLetterAccessToken,
} from "../src/lib/letter-access-token.ts";

test("letter access tokens expire and are bound to one letter", () => {
  const secret = "test-only-secret-that-is-long-enough-for-hmac";
  const now = Date.UTC(2027, 0, 1);
  const token = createLetterAccessToken("letter-a", secret, now);

  assert.equal(canAccessLetter(false, undefined, "letter-a", secret, now), true);
  assert.equal(canAccessLetter(true, undefined, "letter-a", secret, now), false);
  assert.equal(verifyLetterAccessToken(token, "letter-a", secret, now + 1000), true);
  assert.equal(canAccessLetter(true, token, "letter-a", secret, now + 1000), true);
  assert.equal(verifyLetterAccessToken(token, "letter-b", secret, now + 1000), false);
  assert.equal(canAccessLetter(true, token, "letter-b", secret, now + 1000), false);
  assert.equal(
    verifyLetterAccessToken(
      token,
      "letter-a",
      secret,
      now + (LETTER_ACCESS_DURATION_SECONDS + 1) * 1000,
    ),
    false,
  );
  assert.equal(verifyLetterAccessToken(`${token}x`, "letter-a", secret, now), false);
});
