import { ADMIN_COOKIE, verifyAdminSession } from "@/lib/admin-session";
import { isAdminConfigured } from "@/lib/mongodb";

export async function requireAdmin(request: Request) {
  if (!isAdminConfigured()) {
    return {
      response: Response.json({ error: "Administrator sign-in is not configured." }, { status: 503 }),
    };
  }

  const cookie = request.headers.get("cookie") ?? "";
  const token = cookie
    .split(";")
    .map((part) => part.trim())
    .find((part) => part.startsWith(`${ADMIN_COOKIE}=`))
    ?.slice(ADMIN_COOKIE.length + 1);
  if (!verifyAdminSession(token)) {
    return { response: Response.json({ error: "Sign in to continue." }, { status: 401 }) };
  }

  return { userId: process.env.ADMIN_EMAIL!.trim().toLowerCase() };
}
