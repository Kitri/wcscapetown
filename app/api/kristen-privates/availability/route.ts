import { NextResponse } from "next/server";
import { derive, getRateInfo, loadEntries, publicSlots } from "@/lib/server/kristenPrivates";
import { normalizeCode } from "@/lib/kristenPrivates/shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const code = normalizeCode(url.searchParams.get("code") ?? "") || undefined;
    const [entries, rate] = await Promise.all([loadEntries(), getRateInfo()]);
    const d = derive(entries);
    return NextResponse.json({ slots: publicSlots(d, code), rate });
  } catch (err) {
    console.error("kristen-privates availability error", err);
    return NextResponse.json({ error: "Couldn't load Kristen's availability. Please try again." }, { status: 500 });
  }
}
