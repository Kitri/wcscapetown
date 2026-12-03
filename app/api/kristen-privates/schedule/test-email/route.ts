import { NextResponse } from "next/server";
import { getScheduleRole } from "@/lib/server/kristenPrivates";
import { sendIntensiveConfirmation } from "@/lib/server/kristenIntensiveEmail";

export const dynamic = "force-dynamic";

// Admin-only: sends a sample intensive confirmation so the email setup can be checked.
export async function POST(request: Request) {
  if ((await getScheduleRole()) !== "admin") return NextResponse.json({ error: "Admins only." }, { status: 401 });
  let to = "";
  try {
    to = String(((await request.json()) as { to?: string }).to ?? "").trim();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return NextResponse.json({ error: "Enter a valid email address." }, { status: 400 });

  const result = await sendIntensiveConfirmation({ email: to, firstName: "Test", orderRef: "KW-TEST-0000" });
  return NextResponse.json(result, { status: result.ok ? 200 : 502 });
}
