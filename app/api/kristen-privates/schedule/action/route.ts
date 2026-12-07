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
  GAP_MINUTES,
  slotLabel,
  toMinutes,
  MIN_BREAK_MINUTES,
  maxBreakEnd,
  toHHMM,
} from "@/lib/kristenPrivates/shared";

export const dynamic = "force-dynamic";

type Body = {
  action?: string;
  slotId?: string; // a lesson id, e.g. 2026-12-15_13:00
  targetId?: string; // lesson id to move to
  start?: string; // set-lesson-time: HH:MM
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
          `${role === "kristen" ? "Kristen" : "The organisers"} cancelled your ${slotLabel(lesson.id, b.minutes)} lesson.`,
        ]);
        break;
      }
      case "move-lesson":
      case "set-lesson-time": {
        // Move a booked lesson to an open slot (move-lesson), or to any start time and
        // length inside the day's available times (set-lesson-time).
        const b = lesson && d.bookings.get(lesson.id);
        if (!b || !lesson) return bad("That slot isn't booked.");
        let dateKey: string, start: string, minutes: number;
        if (body.action === "move-lesson") {
          const target = lessons.find((l) => l.id === body.targetId);
          if (!target || target.booked) return bad("That time isn't free any more. Refresh and try again.");
          dateKey = target.dateKey;
          start = target.start;
          minutes = b.minutes;
        } else {
          dateKey = String(body.dateKey ?? "");
          start = String(body.start ?? "");
          minutes = Math.round(Number(body.minutes));
          if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(start)) return bad("Pick a start time.");
          if (!Number.isFinite(minutes) || minutes < 15 || minutes > 180) return bad("Pick a lesson length.");
        }
        const day = d.config.days.find((x) => x.dateKey === dateKey);
        if (!day) return bad("Pick one of Kristen's days.");
        const s0 = toMinutes(start);
        const e0 = s0 + minutes;
        if (!day.windows.some(([a, z]) => s0 >= toMinutes(a) && e0 <= toMinutes(z))) {
          return bad(
            `${toHHMM(s0)}–${toHHMM(e0)} is outside Kristen's available times that day (${day.windows
              .map(([a, z]) => `${a}–${z}`)
              .join(", ")}). Widen them in Settings first if you need to.`
          );
        }
        // Clashes: other lessons (with the 5-min changeover) and Kristen's own breaks.
        for (const [otherId, other] of d.bookings) {
          if (other.rowNumber === b.rowNumber || other.dateKey !== dateKey) continue;
          const os = toMinutes(other.start);
          const oe = os + other.minutes;
          if (s0 < oe + GAP_MINUTES && os < e0 + GAP_MINUTES) {
            return bad(`That clashes with ${other.firstName}'s lesson (${slotLabel(otherId, other.minutes)}). Move that one first.`);
          }
        }
        for (const br of d.breaks) {
          if (br.dateKey !== dateKey) continue;
          const bs = toMinutes(br.start);
          const be = toMinutes(br.end);
          if (s0 < be && bs < e0) return bad(`That overlaps your break at ${br.start}–${br.end}. Remove or shorten it first.`);
        }
        const fromLabel = slotLabel(lesson.id, b.minutes);
        const end = toHHMM(e0);
        await setTimes(b.rowNumber, dateKey, start, end);
        const toLabel = slotLabel(`${dateKey}_${start}`, minutes);
        if (fromLabel !== toLabel) {
          if (dateKey !== b.dateKey || start !== b.start) await setNotes(b.rowNumber, moveNote(b.notes, fromLabel, role));
          const who = role === "kristen" ? "Kristen" : "The organisers";
          await sendBookingEmail(b.code, "updated", [
            dateKey === b.dateKey && start === b.start
              ? `${who} changed your ${fromLabel} lesson to ${minutes} minutes (${toLabel}).`
              : `${who} moved your ${fromLabel} lesson to ${toLabel}.`,
          ]);
        }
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
