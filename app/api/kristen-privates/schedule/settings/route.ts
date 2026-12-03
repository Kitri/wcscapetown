import { NextResponse } from "next/server";
import {
  appendRows,
  buildSchedule,
  derive,
  getScheduleRole,
  loadEntries,
  setStatus,
} from "@/lib/server/kristenPrivates";
import { LESSON_MINUTES, slotLabel, toMinutes, validateConfig } from "@/lib/kristenPrivates/shared";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  const role = await getScheduleRole();
  if (!role) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const config = validateConfig(raw);
  if ("error" in config) return NextResponse.json(config, { status: 400 });

  try {
    const d = derive(await loadEntries());

    // Don't let a settings change strand a booked lesson outside the new times.
    const stranded = [...d.bookings.entries()].filter(([, e]) => {
      const day = config.days.find((x) => x.dateKey === e.dateKey);
      const start = toMinutes(e.start);
      return !day?.windows.some(([a, b]) => start >= toMinutes(a) && start + LESSON_MINUTES <= toMinutes(b));
    });
    if (stranded.length) {
      return NextResponse.json(
        {
          error: `These booked lessons would fall outside the new times: ${stranded
            .map(([id, e]) => `${e.firstName} (${slotLabel(id)})`)
            .join(", ")}. Move or cancel them first.`,
        },
        { status: 400 }
      );
    }

    await appendRows([{ code: "SETTINGS", type: "settings", dateKey: "", notes: JSON.stringify(config), firstName: `by ${role}` }]);
    await Promise.all(d.settingsRows.map((e) => setStatus(e.rowNumber, "replaced")));
    return NextResponse.json(await buildSchedule(role));
  } catch (err) {
    console.error("kristen-privates settings error", err);
    return NextResponse.json({ error: "Couldn't save the settings. Please try again." }, { status: 500 });
  }
}
