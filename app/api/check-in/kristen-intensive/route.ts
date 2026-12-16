import { NextResponse } from "next/server";
import { appendToSheet, getSheetValues } from "@/lib/googleSheets";
import { isCheckinAuthed } from "@/lib/server/checkinAuth";
import { CHECKIN_SPREADSHEET_ID } from "@/lib/server/checkinConfig";
import { ATT_COL, ATTENDANCE_RANGE } from "@/lib/server/attendanceColumns";
import { range, tabs } from "@/lib/server/sheetTabs";
import { readBookingRows } from "@/lib/server/kristenIntensiveBookings";
import {
  BOOKED_STATUSES,
  KRISTEN_INTENSIVE_PRICE_CENTS,
  STATUS,
} from "@/lib/server/kristenIntensiveConfig";
import { formatZaTimestamp } from "@/lib/server/timestamp";
import {
  IntensiveAttendee,
  IntensiveList,
  IntensiveMember,
  KRISTEN_INTENSIVE_CHECKIN_EVENT as EVENT,
  KRISTEN_INTENSIVE_DATE_ISO as DATE,
} from "@/lib/kristenIntensiveCheckin";

// Check-in for the Kristen Wallace intensive. The list comes from the bookings
// tab; each check-in is an ordinary Attendance row, so the existing undo works.

const PRICE_RAND = KRISTEN_INTENSIVE_PRICE_CENTS / 100;

const norm = (s: string | undefined) => (s ?? "").toLowerCase().replace(/[^\p{L}]/gu, "");

async function loadList(): Promise<IntensiveList> {
  const [bookings, memberRows, attendance] = await Promise.all([
    readBookingRows(),
    getSheetValues(CHECKIN_SPREADSHEET_ID, range(tabs.classRegMembers(), "A:C")),
    getSheetValues(CHECKIN_SPREADSHEET_ID, ATTENDANCE_RANGE),
  ]);

  const members = memberRows
    .filter((r) => /^\d+$/.test((r[0] ?? "").trim()))
    .map((r) => ({
      member_id: Number(r[0]),
      full_name: `${(r[1] ?? "").trim()} ${(r[2] ?? "").trim()}`.trim(),
      name: norm(r[1]) + " " + norm(r[2]),
      surname: norm(r[2]),
    }));
  const pick = (m: (typeof members)[number]): IntensiveMember => ({
    member_id: m.member_id,
    full_name: m.full_name,
  });

  const tonight = attendance.filter(
    (r) => (r[ATT_COL.date] ?? "").trim() === DATE && (r[ATT_COL.event] ?? "").trim() === EVENT
  );
  const checkedInIds = new Set(tonight.map((r) => Number(r[ATT_COL.memberId])));

  // One entry per person: a confirmed booking wins over abandoned payment attempts.
  const byPerson = new Map<string, { row: string[]; rowNumber: number }>();
  const isBooked = (row: string[]) => BOOKED_STATUSES.has((row[7] ?? "").trim().toLowerCase());
  bookings.forEach((row, i) => {
    if (i === 0 || !(row[2] ?? "").trim()) return;
    const key = [row[1], row[2], row[3]].map(norm).join("|");
    const existing = byPerson.get(key);
    if (existing && isBooked(existing.row) && !isBooked(row)) return;
    byPerson.set(key, { row, rowNumber: i + 1 });
  });

  const attendees: IntensiveAttendee[] = [...byPerson.values()]
    // Cancelled people are not expected: they are treated as not on the list.
    .filter(({ row }) => !(row[7] ?? "").trim().toLowerCase().startsWith("cancel"))
    .map(({ row, rowNumber }) => {
      const firstName = (row[2] ?? "").trim();
      const surname = (row[3] ?? "").trim();
      const status = (row[7] ?? "").trim().toLowerCase();
      const fund = Number(row[9]) || 0;

      let dueRand = 0;
      let paidLabel = "Paid online";
      if (status === STATUS.teacherFund) paidLabel = "Teacher fund";
      else if (status === STATUS.fundAndYocoPaid) paidLabel = "Teacher fund + Yoco";
      else if (!BOOKED_STATUSES.has(status)) {
        dueRand = status === STATUS.fundAndYocoPending ? PRICE_RAND - fund : PRICE_RAND;
        paidLabel = status.includes("venue") ? "Pay at venue" : "Online payment not completed";
      }

      const exact = members.filter((m) => m.name === `${norm(firstName)} ${norm(surname)}`);
      const member = exact.length === 1 ? pick(exact[0]) : null;
      const candidates = member
        ? []
        : (exact.length ? exact : members.filter((m) => m.surname === norm(surname))).map(pick);

      return {
        row: rowNumber,
        orderId: (row[6] ?? "").trim(),
        firstName,
        surname,
        role: (row[4] ?? "").trim(),
        level: (row[5] ?? "").trim(),
        paidLabel,
        dueRand,
        member,
        candidates,
        checkedIn: [member, ...candidates].some((m) => m && checkedInIds.has(m.member_id)),
      };
    })
    .sort((a, b) => `${a.firstName} ${a.surname}`.localeCompare(`${b.firstName} ${b.surname}`));

  const listed = new Set(
    attendees.flatMap((a) => [a.member, ...a.candidates].map((m) => m?.member_id))
  );
  const walkIns = tonight
    .filter((r) => !listed.has(Number(r[ATT_COL.memberId])))
    .map((r) => {
      const id = Number(r[ATT_COL.memberId]);
      return {
        member_id: id,
        full_name: members.find((m) => m.member_id === id)?.full_name ?? `#${id}`,
        paid_via: (r[ATT_COL.paidVia] ?? "").trim(),
        amount: Number(r[ATT_COL.amount]) || 0,
      };
    });

  return { attendees, walkIns, priceRand: PRICE_RAND };
}

async function appendCheckIn(memberId: number, paidVia: string, amount: number, comment: string) {
  const attendance = await getSheetValues(CHECKIN_SPREADSHEET_ID, ATTENDANCE_RANGE);
  const already = attendance.some(
    (r) =>
      Number(r[ATT_COL.memberId]) === memberId &&
      (r[ATT_COL.date] ?? "").trim() === DATE &&
      (r[ATT_COL.event] ?? "").trim() === EVENT
  );
  if (already) {
    return NextResponse.json({ error: "Already checked in" }, { status: 409 });
  }
  await appendToSheet(CHECKIN_SPREADSHEET_ID, ATTENDANCE_RANGE, [
    [
      memberId,
      null, // column B: name lookup
      DATE,
      EVENT,
      paidVia,
      amount,
      EVENT,
      comment,
      "",
      formatZaTimestamp(),
    ],
  ]);
  return NextResponse.json({ ok: true });
}

export async function GET() {
  try {
    if (!(await isCheckinAuthed())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json(await loadList());
  } catch (error) {
    console.error("Intensive check-in list error:", error);
    return NextResponse.json({ error: "Failed to load sign-ups" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  try {
    if (!(await isCheckinAuthed())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = (await request.json()) as {
      walkIn?: boolean;
      row?: number;
      orderId?: string;
      member_id?: number;
      paid_via?: string;
    };
    const memberId = Number(body.member_id);
    const paidVia = body.paid_via === "Cash" || body.paid_via === "Yoco" ? body.paid_via : "";
    const { attendees } = await loadList();

    // Not on the sign-up list: pays at the door.
    if (body.walkIn) {
      if (!Number.isInteger(memberId) || memberId <= 0) {
        return NextResponse.json({ error: "Invalid member_id" }, { status: 400 });
      }
      if (attendees.some((a) => a.member?.member_id === memberId)) {
        return NextResponse.json(
          { error: "They are on the sign-up list. Check them in from the list." },
          { status: 409 }
        );
      }
      if (!paidVia) {
        return NextResponse.json({ error: "Choose Cash or Yoco" }, { status: 400 });
      }
      return await appendCheckIn(memberId, paidVia, PRICE_RAND, "Paid at the door (not on the list)");
    }

    const attendee = attendees.find((a) => a.row === body.row && a.orderId === body.orderId);
    if (!attendee) {
      return NextResponse.json({ error: "Booking not found. Refresh the list." }, { status: 404 });
    }
    // A member added at the door matches by name, so it shows up as attendee.member.
    if (![attendee.member, ...attendee.candidates].some((m) => m?.member_id === memberId)) {
      return NextResponse.json({ error: "That member does not match this booking" }, { status: 400 });
    }
    if (attendee.dueRand > 0 && !paidVia) {
      return NextResponse.json({ error: "Choose Cash or Yoco" }, { status: 400 });
    }

    // Online payments are recorded on the bookings tab, so the amount here is
    // only what was collected at the door (avoids counting the money twice).
    return await appendCheckIn(
      memberId,
      attendee.dueRand > 0 ? paidVia : "",
      attendee.dueRand,
      attendee.dueRand > 0
        ? `Paid at the door (${attendee.orderId})`
        : `${attendee.paidLabel} (${attendee.orderId})`
    );
  } catch (error) {
    console.error("Intensive check-in error:", error);
    return NextResponse.json({ error: "Check-in failed" }, { status: 500 });
  }
}
