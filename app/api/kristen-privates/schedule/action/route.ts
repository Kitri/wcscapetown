import { NextResponse } from "next/server";
import {
  appendRows,
  buildSchedule,
  derive,
  isScheduleAuthed,
  loadEntries,
  setLocation,
  setStatus,
} from "@/lib/server/kristenPrivates";
import { DAY_BY_KEY, SLOT_BY_ID } from "@/lib/kristenPrivates/shared";

export const dynamic = "force-dynamic";

type Body = {
  action?: string;
  slotId?: string;
  dateKey?: string;
  location?: string;
};

export async function POST(request: Request) {
  if (!(await isScheduleAuthed())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    const entries = await loadEntries();
    const d = derive(entries);
    const slot = body.slotId ? SLOT_BY_ID.get(body.slotId) : undefined;
    const allActive = (type: string, id: string) =>
      entries.filter((e) => e.type === type && e.status === "active" && e.slotId === id);

    switch (body.action) {
      case "mark-break": {
        if (!slot) return bad("Unknown slot.");
        if (d.bookings.has(slot.id)) return bad("That slot is booked. Cancel the lesson first.");
        await Promise.all(allActive("open", slot.id).map((e) => setStatus(e.rowNumber, "cancelled")));
        if (!d.manualBreaks.has(slot.id)) {
          await appendRows([{ code: "BREAK", type: "break", dateKey: slot.dateKey, start: slot.start, end: slot.end }]);
        }
        break;
      }
      case "release": {
        // Releases a break: removes Kristen's own break, or overrides an automatic one.
        if (!slot) return bad("Unknown slot.");
        const manual = allActive("break", slot.id);
        if (manual.length) {
          await Promise.all(manual.map((e) => setStatus(e.rowNumber, "cancelled")));
        } else if (!d.released.has(slot.id)) {
          await appendRows([{ code: "RELEASE", type: "open", dateKey: slot.dateKey, start: slot.start, end: slot.end }]);
        }
        break;
      }
      case "unrelease": {
        if (!slot) return bad("Unknown slot.");
        await Promise.all(allActive("open", slot.id).map((e) => setStatus(e.rowNumber, "cancelled")));
        break;
      }
      case "cancel-lesson": {
        if (!slot) return bad("Unknown slot.");
        const b = d.bookings.get(slot.id);
        if (!b) return bad("That slot isn't booked.");
        await setStatus(b.rowNumber, "cancelled by kristen");
        break;
      }
      case "set-lesson-location": {
        if (!slot) return bad("Unknown slot.");
        const b = d.bookings.get(slot.id);
        if (!b) return bad("That slot isn't booked.");
        await setLocation(b.rowNumber, String(body.location ?? "").trim().slice(0, 300));
        break;
      }
      case "set-venue": {
        const dateKey = String(body.dateKey ?? "");
        if (!DAY_BY_KEY.has(dateKey)) return bad("Unknown day.");
        const location = String(body.location ?? "").trim().slice(0, 300);
        await Promise.all(
          entries
            .filter((e) => e.type === "venue" && e.status === "active" && e.dateKey === dateKey)
            .map((e) => setStatus(e.rowNumber, "cancelled"))
        );
        if (location) await appendRows([{ code: "VENUE", type: "venue", dateKey, location }]);
        break;
      }
      default:
        return bad("Unknown action.");
    }

    return NextResponse.json(await buildSchedule());
  } catch (err) {
    console.error("kristen-privates action error", err);
    return NextResponse.json({ error: "Couldn't save that change. Please try again." }, { status: 500 });
  }
}

function bad(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}
