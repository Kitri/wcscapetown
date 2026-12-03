import { NextResponse } from "next/server";
import { KRISTEN_PRIVATES_AUTH_COOKIE } from "@/lib/server/kristenPrivates";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set({ name: KRISTEN_PRIVATES_AUTH_COOKIE, value: "", maxAge: 0, path: "/" });
  return res;
}
