import { getSupabaseAdmin } from "@/lib/supabase-admin";

export async function requireAdmin(request: Request) {
  const authorization = request.headers.get("authorization") ?? "";
  const [scheme, token] = authorization.split(/\s+/, 2);
  if (scheme?.toLowerCase() !== "bearer" || !token) {
    return { response: Response.json({ error: "Sign in to continue." }, { status: 401 }) };
  }

  const supabase = getSupabaseAdmin();
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) {
    return { response: Response.json({ error: "Your session has expired." }, { status: 401 }) };
  }

  const { data: admin, error: adminError } = await supabase
    .from("admin_users")
    .select("user_id")
    .eq("user_id", data.user.id)
    .maybeSingle();
  if (adminError) throw adminError;
  if (!admin) {
    return { response: Response.json({ error: "Administrator access is required." }, { status: 403 }) };
  }

  return { supabase, userId: data.user.id };
}
