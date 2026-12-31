import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export const runtime = "nodejs";

export async function GET() {
  try {
    const { data, error } = await getSupabaseAdmin()
      .from("site_settings")
      .select("new_year")
      .eq("singleton", true)
      .single();
    if (error) throw error;
    return NextResponse.json({ year: data.new_year });
  } catch (error) {
    console.error("Site year could not be loaded:", error);
    return NextResponse.json({ error: "The site year is not configured." }, { status: 503 });
  }
}
