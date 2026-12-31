import { NextResponse } from "next/server";
import {
  ADMIN_COOKIE,
  authenticateAdmin,
  createAdminSession,
  verifyAdminSession,
} from "@/lib/admin-session";
import { isAdminConfigured, isMongoConfigured } from "@/lib/mongodb";

export const runtime = "nodejs";

const cookieOptions = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
};

export async function GET(request: Request) {
  return NextResponse.json({
    configured: isAdminConfigured() && isMongoConfigured(),
    authenticated: verifyAdminSession(
      request.headers
        .get("cookie")
        ?.split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith(`${ADMIN_COOKIE}=`))
        ?.slice(ADMIN_COOKIE.length + 1),
    ),
  });
}

export async function POST(request: Request) {
  if (!isAdminConfigured() || !isMongoConfigured()) {
    return NextResponse.json({ error: "MongoDB or administrator sign-in is not configured." }, { status: 503 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Enter your email and password." }, { status: 400 });
  }
  if (!body || typeof body !== "object") {
    return NextResponse.json({ error: "Enter your email and password." }, { status: 400 });
  }

  const { email, password } = body as Record<string, unknown>;
  if (
    typeof email !== "string" ||
    typeof password !== "string" ||
    !authenticateAdmin(email, password)
  ) {
    return NextResponse.json({ error: "The email or password is incorrect." }, { status: 401 });
  }

  const session = createAdminSession(email.trim().toLowerCase());
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE, session.token, {
    ...cookieOptions,
    maxAge: session.expiresAt - Math.floor(Date.now() / 1000),
  });
  return response;
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  response.cookies.set(ADMIN_COOKIE, "", { ...cookieOptions, maxAge: 0 });
  return response;
}
