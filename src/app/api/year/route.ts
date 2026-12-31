import { NextResponse } from "next/server";
import { getDatabase, type SiteSettingsRecord } from "@/lib/mongodb";

export const runtime = "nodejs";

export async function GET() {
  try {
    const settings = await (await getDatabase())
      .collection<SiteSettingsRecord>("site_settings")
      .findOne({ _id: "site" }, { projection: { new_year: 1 } });
    if (!settings || !Number.isInteger(settings.new_year)) {
      throw new Error("The site year has not been configured.");
    }
    return NextResponse.json({ year: settings.new_year });
  } catch (error) {
    console.error("Site year could not be loaded:", error);
    return NextResponse.json({ error: "The site year is not configured." }, { status: 503 });
  }
}
