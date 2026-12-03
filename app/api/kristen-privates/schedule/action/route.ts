import { NextResponse } from "next/server";
import {
  appendRows,
  buildSchedule,
  derive,
  getScheduleRole,
  loadEntries,
  moveNote,
  planFor,
  setLocation,
  setNotes,
  setStatus,
  setTimes,
} from "@/lib/server/kristenPrivates";
import { sendBookingEmail } from "@/lib/server/kristenPrivatesEmail";
import {
  DEFAULT_BREAK_MINUTES,
  slotLabel,
  MIN_BREAK_MINUTES,
  maxBreakEnd,
  toHHMM,
} from "@/lib/kristenPrivates/shared";

export const dynamic = "force-dynamic";

type Body = {
  action?: string;
  slotId?: string; // a lesson id, e.g. 2026-12-15_13:00
  targetId?: string; // lesson id to move to
  breakKey?: string; // row number of a break
  minutes?: number;
  dateKey?: string;
  location?: string;
};

export async function POST(request: Request) {
  const role = await getScheduleRole();
  if (!role) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: Body;
  try {
    body = (await request.json()) as Body;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  try {
    const entries = await loadEntries();
    const d = derive(entries);
    const { items, lessons } = planFor(d);
    const lesson = body.slotId ? lessons.find((l) => l.id === body.slotId) : undefined;
    const brk = body.breakKey ? d.breaks.find((e) => String(e.rowNumber) === body.breakKey) : undefined;
    const activeOpenRows = (id: string) =>
      entries.filter((e) => e.type === "open" && e.status === "active" && e.slotId === id);

    const breakEndFor = (dateKey: string, startMinutes: number, minutes: number) => {
      const m = Math.round(Number(minutes));
      if (!Number.isFinite(m) || m < MIN_BREAK_MINUTES) return { error: `Breaks need to be at least ${MIN_BREAK_MINUTES} minutes.` };
      const limit = maxBreakEnd(d.config, items, dateKey, startMinutes);
      if (startMinutes + m > limit) {
        const next = items.find((it) => it.dateKey === dateKey && it.startMinutes === limit);
        const who = next?.kind === "lesson" ? d.bookings.get(next.id) : undefined;
        return {
          error: who
            ? `That would run into ${who.firstName}'s lesson at ${toHHMM(limit)}. Move that lesson first, or keep the break to ${limit - startMinutes} min.`
            : `The longest this break can be is ${limit - startMinutes} min.`,
        };
      }
      return { end: toHHMM(startMinutes + m) };
    };

    switch (body.action) {
      case "make-break": {
        // Turn an open slot (or an automatic break) into one of Kristen's breaks.
        const autoBrk = items.find((it) => it.kind === "break" && it.auto && it.key === `auto:${body.slotId}`);
        const spot = lesson && !lesson.booked ? lesson : autoBrk;
        if (!spot || !body.slotId) return bad("Pick an open slot.");
        const r = breakEndFor(spot.dateKey, spot.startMinutes, Number(body.minutes ?? DEFAULT_BREAK_MINUTES));
        if ("error" in r) return bad(r.error!);
        await Promise.all(activeOpenRows(body.slotId).map((e) => setStatus(e.rowNumber, "cancelled")));
        await appendRows([{ code: "BREAK", type: "break", dateKey: spot.dateKey, start: spot.start, end: r.end, notes: `by ${role}` }]);
        break;
      }
      case "set-break-length": {
        if (!brk) return bad("That break no longer exists. Refresh and try again.");
        const start = items.find((it) => it.kind === "break" && it.key === body.breakKey)!;
        const r = breakEndFor(brk.dateKey, start.startMinutes, Number(body.minutes));
        if ("error" in r) return bad(r.error!);
        await setTimes(brk.rowNumber, brk.dateKey, brk.start, r.end!);
        break;
      }
      case "remove-break": {
        if (!brk) return bad("That break no longer exists. Refresh and try again.");
        await setStatus(brk.rowNumber, "cancelled");
        break;
      }
      case "release": {
        // Make an automatic break bookable.
        const autoBrk = items.find((it) => it.kind === "break" && it.auto && it.key === `auto:${body.slotId}`);
        const spot = lesson ?? autoBrk;
        if (!spot || !body.slotId) return bad("Unknown slot.");
        if (!d.released.has(body.slotId)) {
          await appendRows([{ code: "RELEASE", type: "open", dateKey: spot.dateKey, start: spot.start, end: toHHMM(spot.startMinutes + 45), notes: `by ${role}` }]);
        }
        break;
      }
      case "unrelease": {
        if (!body.slotId) return bad("Unknown slot.");
        await Promise.all(activeOpenRows(body.slotId).map((e) => setStatus(e.rowNumber, "cancelled")));
        break;
      }
      case "cancel-lesson": {
        const b = lesson && d.bookings.get(lesson.id);
        if (!b) return bad("That slot isn't booked.");
        await setStatus(b.rowNumber, `cancelled by ${role}`);
        await sendBookingEmail(b.code, "updated", [
          `${role === "kristen" ? "Kristen" : "The organisers"} cancelled your ${slotLabel(lesson.id)} lesson.`,
        ]);
        break;
      }
      case "move-lesson": {
        const b = lesson && d.bookings.get(lesson.id);
        if (!b || !lesson) return bad("That slot isn't booked.");
        const target = lessons.find((l) => l.id === body.targetId);
        if (!target || target.booked) return bad("That time isn't free any more. Refresh and try again.");
        await setTimes(b.rowNumber, target.dateKey, target.start, target.end);
        await setNotes(b.rowNumber, moveNote(b.notes, lesson.id, role));
        await sendBookingEmail(b.code, "updated", [
          `${role === "kristen" ? "Kristen" : "The organisers"} moved your ${slotLabel(lesson.id)} lesson to ${slotLabel(target.id)}.`,
        ]);
        break;
      }
      case "set-lesson-location": {
        const b = lesson && d.bookings.get(lesson.id);
        if (!b) return bad("That slot isn't booked.");
        await setLocation(b.rowNumber, String(body.location ?? "").trim().slice(0, 300));
        break;
      }
      case "set-venue": {
        const dateKey = String(body.dateKey ?? "");
        if (!d.config.days.some((x) => x.dateKey === dateKey)) return bad("Unknown day.");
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

    return NextResponse.json(await buildSchedule(role));
  } catch (err) {
    console.error("kristen-privates action error", err);
    return NextResponse.json({ error: "Couldn't save that change. Please try again." }, { status: 500 });
  }
}

function bad(error: string) {
  return NextResponse.json({ error }, { status: 400 });
}
