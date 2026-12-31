import assert from "node:assert/strict";
import { test } from "node:test";
import { displayName, normalizeName, validName } from "../src/lib/name.ts";

test("normalizes case, unicode whitespace, and composed characters", () => {
  assert.equal(normalizeName("  ALEX\u00a0  SMITH "), "alex smith");
  assert.equal(normalizeName("Jose\u0301"), "josé");
});

test("preserves exact multi-part names while formatting display capitalization", () => {
  assert.equal(displayName("  mARY-jane o'NEIL  "), "Mary-Jane O'Neil");
  assert.notEqual(normalizeName("Ann Lee"), normalizeName("Anne Lee"));
});

test("rejects empty, too-long, and control-character names", () => {
  assert.equal(validName(" "), false);
  assert.equal(validName("A".repeat(81)), false);
  assert.equal(validName("Sam\u0000"), false);
  assert.equal(validName("Zoë"), true);
});
