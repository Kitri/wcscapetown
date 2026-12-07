import { NextResponse } from "next/server";
import {
  appendRows,
  bookingRowsForCode,
  derive,
  getRateInfo,
  lastMove,
  loadEntries,
  locationFor,
  lostToEarlier,
  parseContact,
  parsePicks,
  publicAvailability,
  setContact,
  setStatus,
  setTimes,
} from "@/lib/server/kristenPrivates";
import { logError, logInfo } from "@/lib/blobLogger";
import { sendBookingEmail } from "@/lib/server/kristenPrivatesEmail";
import {
  MAX_SLOTS_PER_BOOKING,
  dayLabels,
  normalizeCode,
  parseLessonId,
  slotLabel,
  sortSlotIds,
  toHHMM,
  toMinutes,
  validatePicks,
} from "@/lib/kristenPrivates/shared";

export const dynamic = "force-dynamic";

const NOT_FOUND = { error: "We couldn't find a booking with that code. Check it and try again." };

function fail(scope: string, err: unknown) {
  logError(scope, "failed", {}, err instanceof Error ? err : new Error(String(err))).catch(console.error);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

export async function GET(request: Request) {
  const code = normalizeCode(new URL(request.url).searchParams.get("code") ?? "");
  if (!code) return NextResponse.json(NOT_FOUND, { status: 404 });
  try {
    const entries = await loadEntries();
    const rows = bookingRowsForCode(entries, code);
    if (rows.length === 0) return NextResponse.json(NOT_FOUND, { status: 404 });
    const d = derive(entries);
    const rate = await getRateInfo(d.config);
    const active = rows.filter((r) => r.status === "active");
    const cancelledByOrganiser = rows.filter((r) => r.status.startsWith("cancelled by "));
    const contactRow = active[0] ?? rows[rows.length - 1];
    const toSlot = (r: (typeof rows)[number]) => ({
      id: r.slotId,
      dateKey: r.dateKey,
      dayLabel: dayLabels(r.dateKey).label,
      start: r.start,
      end: r.end,
      minutes: r.minutes,
      location: locationFor(d, r),
      movedFrom: lastMove(r.notes)?.from ?? null,
      movedBy: lastMove(r.notes)?.by ?? null,
      cancelledBy: r.status.startsWith("cancelled by ") ? r.status.replace("cancelled by ", "") : null,
    });
    return NextResponse.json({
      code,
      firstName: contactRow.firstName,
      surname: contactRow.surname,
      phone: contactRow.phone,
      email: contactRow.email,
      slots: sortSlotIds(active.map((r) => r.slotId)).map((id) => toSlot(active.find((r) => r.slotId === id)!)),
      cancelledByOrganiser: cancelledByOrganiser.map(toSlot),
      rate,
      config: d.config,
    });
  } catch (err) {
    return fail("kristen_privates_view", err);
  }
}

export async function PUT(request: Request) {
  let data: Record<string, unknown>;
  try {
    data = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const code = normalizeCode(String(data.code ?? ""));
  if (!code) return NextResponse.json(NOT_FOUND, { status: 404 });
  const contact = parseContact(data);
  if ("error" in contact) return NextResponse.json(contact, { status: 400 });
  const picks = parsePicks(data.slots, MAX_SLOTS_PER_BOOKING);
  if ("error" in picks) return NextResponse.json(picks, { status: 400 });
  const label = (id: string) => slotLabel(id, picks.find((p) => p.id === id)?.minutes);

  try {
    const entries = await loadEntries();
    const mine = bookingRowsForCode(entries, code).filter((r) => r.status === "active");
    if (mine.length === 0) return NextResponse.json(NOT_FOUND, { status: 404 });

    const d = derive(entries);
    // Lessons you already hold (at the same length) are always fine to keep.
    const held = new Map(mine.map((r) => [r.slotId, r.minutes]));
    const bad = validatePicks(d.config, publicAvailability(d, code), picks, held);
    if (bad.length) {
      return NextResponse.json(
        { error: `Sorry, ${bad.map((b) => `${label(b.id)} ${b.reason}`).join("; ")}.`, unavailable: bad.map((b) => b.id) },
        { status: 409 }
      );
    }

    const wantedIds = picks.map((p) => p.id);
    const keep = mine.filter((r) => wantedIds.includes(r.slotId));
    const remove = mine.filter((r) => !wantedIds.includes(r.slotId));
    const add = picks.filter((p) => !held.has(p.id));
    const resized = keep.filter((r) => picks.find((p) => p.id === r.slotId)!.minutes !== r.minutes);

    await appendRows(
      add.map((pk) => {
        const p = parseLessonId(pk.id)!;
        return { code, type: "booking" as const, dateKey: p.dateKey, start: p.start, end: toHHMM(toMinutes(p.start) + pk.minutes), ...contact };
      })
    );

    if (add.length) {
      const lost = lostToEarlier(await loadEntries(), code, add.map((p) => p.id));
      if (lost.length) {
        const fresh = bookingRowsForCode(await loadEntries(), code).filter(
          (r) => r.status === "active" && add.some((p) => p.id === r.slotId) && !held.has(r.slotId)
        );
        await Promise.all(fresh.map((r) => setStatus(r.rowNumber, "cancelled")));
        return NextResponse.json(
          { error: `Someone booked ${lost.map(label).join(" and ")} a moment before you. Your booking hasn't changed.`, unavailable: lost },
          { status: 409 }
        );
      }
    }

    await Promise.all(remove.map((r) => setStatus(r.rowNumber, "cancelled")));
    await Promise.all(
      resized.map((r) => {
        const m = picks.find((p) => p.id === r.slotId)!.minutes;
        return setTimes(r.rowNumber, r.dateKey, r.start, toHHMM(toMinutes(r.start) + m));
      })
    );
    await Promise.all(
      keep
        .filter((r) => r.firstName !== contact.firstName || r.surname !== contact.surname || r.phone !== contact.phone || r.email !== contact.email)
        .map((r) => setContact(r.rowNumber, contact))
    );

    logInfo("kristen_privates_edit", "Edited", { code, add, remove: remove.map((r) => r.slotId) }).catch(console.error);
    const contactChanged = mine.some(
      (r) => r.firstName !== contact.firstName || r.surname !== contact.surname || r.phone !== contact.phone || r.email !== contact.email
    );
    const changes = [
      ...add.map((p) => `Added ${slotLabel(p.id, p.minutes)}`),
      ...resized.map((r) => `Changed ${slotLabel(r.slotId, r.minutes)} to ${label(r.slotId)}`),
      ...remove.map((r) => `Cancelled ${slotLabel(r.slotId, r.minutes)}`),
      ...(contactChanged ? ["Your contact details were updated"] : []),
    ];
    if (changes.length) await sendBookingEmail(code, "updated", changes);
    return NextResponse.json({ ok: true, code });
  } catch (err) {
    return fail("kristen_privates_edit", err);
  }
}

export async function DELETE(request: Request) {
  let data: Record<string, unknown>;
  try {
    data = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  const code = normalizeCode(String(data.code ?? ""));
  if (!code) return NextResponse.json(NOT_FOUND, { status: 404 });
  try {
    const mine = bookingRowsForCode(await loadEntries(), code).filter((r) => r.status === "active");
    if (mine.length === 0) return NextResponse.json(NOT_FOUND, { status: 404 });
    await Promise.all(mine.map((r) => setStatus(r.rowNumber, "cancelled")));
    logInfo("kristen_privates_cancel", "Cancelled", { code }).catch(console.error);
    await sendBookingEmail(code, "cancelled", mine.map((r) => `Cancelled ${slotLabel(r.slotId, r.minutes)}`));
    return NextResponse.json({ ok: true });
  } catch (err) {
    return fail("kristen_privates_cancel", err);
  }
}
