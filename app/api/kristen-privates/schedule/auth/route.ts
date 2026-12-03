import { NextResponse } from "next/server";
import { KRISTEN_PRIVATES_AUTH_COOKIE, tokenForPasscode } from "@/lib/server/kristenPrivates";

export async function POST(request: Request) {
  let passcode = "";
  try {
    passcode = String(((await request.json()) as { passcode?: string }).passcode ?? "").trim();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const token = passcode ? tokenForPasscode(passcode) : null;
  if (!token) return NextResponse.json({ ok: false, error: "That passcode isn't right." }, { status: 401 });
  const res = NextResponse.json({ ok: true, role: token.split(".")[0] });
  res.cookies.set({
    name: KRISTEN_PRIVATES_AUTH_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 60, // 60 days
    path: "/",
  });
  return res;
}
