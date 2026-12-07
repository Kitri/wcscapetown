import { NextResponse } from "next/server";
import {
  appendRows,
  derive,
  generateCode,
  loadEntries,
  lostToEarlier,
  parseContact,
  parsePicks,
  publicAvailability,
  setStatus,
} from "@/lib/server/kristenPrivates";
import { logError, logInfo } from "@/lib/blobLogger";
import { sendBookingEmail } from "@/lib/server/kristenPrivatesEmail";
import { MAX_SLOTS_PER_BOOKING, parseLessonId, slotLabel, toHHMM, toMinutes, validatePicks } from "@/lib/kristenPrivates/shared";

export const dynamic = "force-dynamic";

export async function POST(request: Request) {
  let data: Record<string, unknown>;
  try {
    data = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const contact = parseContact(data, { requireEmail: true });
  if ("error" in contact) return NextResponse.json(contact, { status: 400 });
  const picks = parsePicks(data.slots, MAX_SLOTS_PER_BOOKING);
  if ("error" in picks) return NextResponse.json(picks, { status: 400 });
  const label = (id: string) => slotLabel(id, picks.find((p) => p.id === id)?.minutes);

  try {
    const entries = await loadEntries();
    const d = derive(entries);
    const bad = validatePicks(d.config, publicAvailability(d), picks);
    if (bad.length) {
      return NextResponse.json(
        { error: `Sorry, ${bad.map((b) => `${label(b.id)} ${b.reason}`).join("; ")}.`, unavailable: bad.map((b) => b.id) },
        { status: 409 }
      );
    }

    const code = generateCode(new Set(entries.map((e) => e.code)));
    await appendRows(
      picks.map((pk) => {
        const p = parseLessonId(pk.id)!;
        const end = toHHMM(toMinutes(p.start) + pk.minutes);
        return { code, type: "booking" as const, dateKey: p.dateKey, start: p.start, end, ...contact };
      })
    );

    // Sheets has no transactions: re-read and make sure nobody beat us to a time.
    const lost = lostToEarlier(await loadEntries(), code, picks.map((p) => p.id));
    if (lost.length) {
      const mine = (await loadEntries()).filter((e) => e.code === code && e.status === "active");
      await Promise.all(mine.map((e) => setStatus(e.rowNumber, "cancelled")));
      return NextResponse.json(
        { error: `Someone booked ${lost.map(label).join(" and ")} a moment before you. Please pick again.`, unavailable: lost },
        { status: 409 }
      );
    }

    logInfo("kristen_privates_book", "Booked", { code, picks }).catch(console.error);
    const emailed = await sendBookingEmail(code, "confirmed");
    return NextResponse.json({ ok: true, code, emailed });
  } catch (err) {
    logError("kristen_privates_book", "Booking failed", {}, err instanceof Error ? err : new Error(String(err))).catch(console.error);
    return NextResponse.json({ error: "Something went wrong saving your booking. Please try again." }, { status: 500 });
  }
}
