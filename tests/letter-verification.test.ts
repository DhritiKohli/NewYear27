import assert from "node:assert/strict";
import { test } from "node:test";
import {
  canAccessLetter,
  createLetterAccessToken,
} from "../src/lib/letter-access-token.ts";
import { hashSecurityAnswer } from "../src/lib/security-answer.ts";
import { verifyPersonalLetterAnswer } from "../src/lib/letter-verification.ts";

test("answers unlock only their matching published letter and recipient", async () => {
  const firstHash = await hashSecurityAnswer("first answer");
  const secondHash = await hashSecurityAnswer("second answer");
  const firstLetter = {
    id: "letter-a",
    normalized_first_name: "alex",
    normalized_last_name: "smith",
    security_enabled: true,
    security_question: "What was the first answer?",
    security_answer_hash: firstHash,
  };
  const secondLetter = {
    id: "letter-b",
    normalized_first_name: "jordan",
    normalized_last_name: "lee",
    security_enabled: true,
    security_question: "What was the second answer?",
    security_answer_hash: secondHash,
  };

  const secret = "test-only-secret-that-is-long-enough-for-hmac";
  const now = Date.UTC(2027, 0, 1);
  assert.equal(canAccessLetter(true, undefined, firstLetter.id, secret, now), false);
  const correctAnswer = await verifyPersonalLetterAnswer(
    firstLetter,
    "alex",
    "smith",
    " FIRST ANSWER ",
  );
  assert.equal(correctAnswer, true);
  const token = correctAnswer
    ? createLetterAccessToken(firstLetter.id, secret, now)
    : undefined;
  assert.equal(canAccessLetter(true, token, firstLetter.id, secret, now), true);
  assert.equal(
    await verifyPersonalLetterAnswer(firstLetter, "alex", "smith", "second answer"),
    false,
  );
  assert.equal(canAccessLetter(true, undefined, firstLetter.id, secret, now), false);
  assert.equal(
    await verifyPersonalLetterAnswer(secondLetter, "jordan", "lee", "first answer"),
    false,
  );
  assert.equal(canAccessLetter(true, token, secondLetter.id, secret, now), false);
  assert.equal(
    await verifyPersonalLetterAnswer(firstLetter, "jordan", "lee", "first answer"),
    false,
  );
  assert.equal(
    await verifyPersonalLetterAnswer(
      { ...firstLetter, security_enabled: false },
      "alex",
      "smith",
      "first answer",
    ),
    false,
  );
});
