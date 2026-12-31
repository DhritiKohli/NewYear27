import "server-only";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { getAppSecret, isAdminConfigured } from "@/lib/mongodb";

export const ADMIN_COOKIE = "newyear27_admin";
const SESSION_DURATION_SECONDS = 8 * 60 * 60;

function signature(payload: string) {
  return createHmac("sha256", getAppSecret()).update(payload).digest("base64url");
}

function equalSecret(left: string, right: string) {
  const leftHash = createHash("sha256").update(left).digest();
  const rightHash = createHash("sha256").update(right).digest();
  return timingSafeEqual(leftHash, rightHash);
}

function credentialVersion() {
  return createHmac("sha256", getAppSecret())
    .update(`${process.env.ADMIN_EMAIL?.trim().toLowerCase()}\0${process.env.ADMIN_PASSWORD}`)
    .digest("base64url");
}

export function createAdminSession(email: string) {
  const expiresAt = Math.floor(Date.now() / 1000) + SESSION_DURATION_SECONDS;
  const payload = Buffer.from(JSON.stringify({ email, expiresAt, version: credentialVersion() })).toString(
    "base64url",
  );
  return { token: `${payload}.${signature(payload)}`, expiresAt };
}

export function verifyAdminSession(token: string | undefined) {
  if (!token || !isAdminConfigured()) return false;
  const [payload, suppliedSignature] = token.split(".");
  if (!payload || !suppliedSignature) return false;

  const expectedSignature = signature(payload);
  if (!equalSecret(suppliedSignature, expectedSignature)) return false;

  try {
    const claims: unknown = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    return (
      claims !== null &&
      typeof claims === "object" &&
      "email" in claims &&
      "expiresAt" in claims &&
      "version" in claims &&
      claims.email === process.env.ADMIN_EMAIL?.trim().toLowerCase() &&
      typeof claims.expiresAt === "number" &&
      claims.expiresAt > Math.floor(Date.now() / 1000) &&
      typeof claims.version === "string" &&
      equalSecret(claims.version, credentialVersion())
    );
  } catch {
    return false;
  }
}

export function authenticateAdmin(email: string, password: string) {
  const configuredEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const configuredPassword = process.env.ADMIN_PASSWORD;
  return Boolean(
    isAdminConfigured() &&
      configuredEmail &&
      configuredPassword &&
      equalSecret(email.trim().toLowerCase(), configuredEmail) &&
      equalSecret(password, configuredPassword),
  );
}
