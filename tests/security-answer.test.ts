import assert from "node:assert/strict";
import { test } from "node:test";
import {
  hashSecurityAnswer,
  normalizeSecurityAnswer,
  validSecurityAnswer,
  verifySecurityAnswer,
} from "../src/lib/security-answer.ts";

test("normalizes case, Unicode compatibility characters, and surrounding whitespace", () => {
  assert.equal(normalizeSecurityAnswer("  Ｆavorite   COLOR  "), "favorite color");
  assert.equal(normalizeSecurityAnswer("  Café "), "café");
});

test("hashes answers with independent salts and verifies normalized answers", async () => {
  const firstHash = await hashSecurityAnswer("  Blue   Moon ");
  const secondHash = await hashSecurityAnswer("Blue Moon");

  assert.notEqual(firstHash, "Blue Moon");
  assert.notEqual(firstHash, secondHash);
  assert.equal(await verifySecurityAnswer("blue moon", firstHash), true);
  assert.equal(await verifySecurityAnswer("red moon", firstHash), false);
  assert.equal(await verifySecurityAnswer("blue moon", secondHash), true);
});

test("rejects empty, oversized, and control-character answers", () => {
  assert.equal(validSecurityAnswer("  "), false);
  assert.equal(validSecurityAnswer("a".repeat(201)), false);
  assert.equal(validSecurityAnswer("answer\u0000"), false);
});
