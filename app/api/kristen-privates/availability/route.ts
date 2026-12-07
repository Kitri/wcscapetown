import { NextResponse } from "next/server";
import { derive, getRateInfo, loadEntries, publicAvailability } from "@/lib/server/kristenPrivates";
import { normalizeCode } from "@/lib/kristenPrivates/shared";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    const url = new URL(request.url);
    const code = normalizeCode(url.searchParams.get("code") ?? "") || undefined;
    const d = derive(await loadEntries());
    return NextResponse.json({ avail: publicAvailability(d, code), rate: await getRateInfo(d.config), config: d.config });
  } catch (err) {
    console.error("kristen-privates availability error", err);
    return NextResponse.json({ error: "Couldn't load Kristen's availability. Please try again." }, { status: 500 });
  }
}
