import { NextResponse } from "next/server";
import {
  appendRows,
  derive,
  generateCode,
  loadEntries,
  parseContact,
  parseSlotIds,
  bookedIds,
  planFor,
  setStatus,
} from "@/lib/server/kristenPrivates";
import { logError, logInfo } from "@/lib/blobLogger";
import { sendBookingEmail } from "@/lib/server/kristenPrivatesEmail";
import {
  MAX_SLOTS_PER_BOOKING,
  findUnbookable,
  parseLessonId,
  slotLabel,
  sortSlotIds,
} from "@/lib/kristenPrivates/shared";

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
  const ids = parseSlotIds(data.slots, MAX_SLOTS_PER_BOOKING);
  if ("error" in ids) return NextResponse.json(ids, { status: 400 });
  const slots = sortSlotIds(ids);

  try {
    const entries = await loadEntries();
    const d = derive(entries);
    const bad = findUnbookable(slots, bookedIds(d), planFor(d).lessons, d.released, d.config.maxConsecutive);
    if (bad.length) {
      return NextResponse.json(
        { error: `Sorry, ${bad.map(slotLabel).join(" and ")} ${bad.length > 1 ? "are" : "is"} no longer available.`, unavailable: bad },
        { status: 409 }
      );
    }

    const code = generateCode(new Set(entries.map((e) => e.code)));
    await appendRows(
      slots.map((id) => {
        const s = parseLessonId(id)!;
        return { code, type: "booking" as const, dateKey: s.dateKey, start: s.start, end: s.end, ...contact };
      })
    );

    // Sheets has no transactions: re-read and make sure nobody beat us to a slot.
    const after = derive(await loadEntries());
    const lost = slots.filter((id) => after.bookings.get(id)?.code !== code);
    if (lost.length) {
      const mine = (await loadEntries()).filter((e) => e.code === code && e.status === "active");
      await Promise.all(mine.map((e) => setStatus(e.rowNumber, "cancelled")));
      return NextResponse.json(
        { error: `Someone booked ${lost.map(slotLabel).join(" and ")} a moment before you. Please pick again.`, unavailable: lost },
        { status: 409 }
      );
    }

    logInfo("kristen_privates_book", "Booked", { code, slots }).catch(console.error);
    const emailed = await sendBookingEmail(code, "confirmed");
    return NextResponse.json({ ok: true, code, emailed });
  } catch (err) {
    logError("kristen_privates_book", "Booking failed", {}, err instanceof Error ? err : new Error(String(err))).catch(console.error);
    return NextResponse.json({ error: "Something went wrong saving your booking. Please try again." }, { status: 500 });
  }
}
