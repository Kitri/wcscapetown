import { NextResponse } from "next/server";
import { buildSchedule, isScheduleAuthed } from "@/lib/server/kristenPrivates";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await isScheduleAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    return NextResponse.json(await buildSchedule());
  } catch (err) {
    console.error("kristen-privates schedule error", err);
    return NextResponse.json({ error: "Couldn't load the schedule." }, { status: 500 });
  }
}
