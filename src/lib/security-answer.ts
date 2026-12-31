import { randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const KEY_LENGTH = 64;
const SALT_LENGTH = 16;
const SCRYPT_COST = 1 << 15;
const SCRYPT_BLOCK_SIZE = 8;
const SCRYPT_PARALLELIZATION = 1;
const SCRYPT_MAX_MEMORY = 64 * 1024 * 1024;

export function normalizeSecurityAnswer(value: string) {
  return value.normalize("NFKC").trim().replace(/\s+/gu, " ").toLowerCase();
}

export function validSecurityAnswer(value: string) {
  if (value.length > 200) return false;
  const normalized = normalizeSecurityAnswer(value);
  return (
    normalized.length > 0 &&
    normalized.length <= 200 &&
    !/[\u0000-\u001f\u007f]/u.test(normalized)
  );
}

function deriveKey(value: string, salt: Buffer) {
  return new Promise<Buffer>((resolve, reject) => {
    scrypt(
      value,
      salt,
      KEY_LENGTH,
      {
        N: SCRYPT_COST,
        r: SCRYPT_BLOCK_SIZE,
        p: SCRYPT_PARALLELIZATION,
        maxmem: SCRYPT_MAX_MEMORY,
      },
      (error, key) => {
        if (error) reject(error);
        else resolve(key);
      },
    );
  });
}

export async function hashSecurityAnswer(answer: string) {
  if (!validSecurityAnswer(answer)) {
    throw new Error("A valid security answer is required.");
  }

  const salt = randomBytes(SALT_LENGTH);
  const key = await deriveKey(normalizeSecurityAnswer(answer), salt);
  return [
    "scrypt",
    SCRYPT_COST,
    SCRYPT_BLOCK_SIZE,
    SCRYPT_PARALLELIZATION,
    salt.toString("base64url"),
    key.toString("base64url"),
  ].join("$");
}

export async function verifySecurityAnswer(answer: string, encodedHash: string) {
  if (!validSecurityAnswer(answer)) return false;

  const parts = encodedHash.split("$");
  if (
    parts.length !== 6 ||
    parts[0] !== "scrypt" ||
    parts[1] !== String(SCRYPT_COST) ||
    parts[2] !== String(SCRYPT_BLOCK_SIZE) ||
    parts[3] !== String(SCRYPT_PARALLELIZATION)
  ) {
    return false;
  }

  const salt = Buffer.from(parts[4], "base64url");
  const expected = Buffer.from(parts[5], "base64url");
  if (salt.length !== SALT_LENGTH || expected.length !== KEY_LENGTH) return false;

  const actual = await deriveKey(normalizeSecurityAnswer(answer), salt);
  return timingSafeEqual(actual, expected);
}
