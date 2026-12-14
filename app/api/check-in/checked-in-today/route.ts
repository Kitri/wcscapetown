import { tabs, range } from "@/lib/server/sheetTabs";
import { NextResponse } from "next/server";
import { getSheetValues } from "@/lib/googleSheets";
import { formatZaDateISO, parseZaDateISO } from "@/lib/zaDate";
import { CHECKIN_EVENT_NAME, getClassRegSheetId } from "@/lib/server/checkinConfig";
import { isCheckinAuthed } from "@/lib/server/checkinAuth";
import { ATT_COL } from "@/lib/server/attendanceColumns";

function parseMemberId(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return NaN;
  const id = Number(digits);
  return Number.isFinite(id) ? id : NaN;
}

type Item = {
  member_id: number;
  full_name: string;
  type: string;
  paid_via: string;
  paid_amount: number;
  comment: string;
  rowNumber: number; // 1-based row number in Attendance sheet
};

export async function GET(request: Request) {
  try {
    if (!(await isCheckinAuthed())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { searchParams } = new URL(request.url);
    const dateISOParam = (searchParams.get("date") ?? "").trim();
    const date = dateISOParam ? parseZaDateISO(dateISOParam) : null;

    if (dateISOParam && !date) {
      return NextResponse.json({ error: "Invalid date" }, { status: 400 });
    }

    const eventParam = (searchParams.get("event") ?? "").trim();
    const eventName = eventParam || CHECKIN_EVENT_NAME;

    const today = dateISOParam || formatZaDateISO(date ?? undefined);

    const idToName = new Map<number, string>();
    // Members mapping
    const memberRows = await getSheetValues(getClassRegSheetId(), range(tabs.classRegMembers(), "A:C"));
    for (const row of memberRows) {
      const firstCell = (row[0] ?? "").trim().toLowerCase();
      if (!firstCell || firstCell === "member_id") continue;
      const id = parseMemberId(row[0] ?? "");
      if (!Number.isFinite(id)) continue;
      const first = (row[1] ?? "").trim();
      const sur = (row[2] ?? "").trim();
      const full_name = `${first} ${sur}`.trim();
      if (full_name) idToName.set(id, full_name);
    }

    const attendanceRows = await getSheetValues(getClassRegSheetId(), range(tabs.classRegAttendance(), "A:H"));

    const items: Item[] = [];
    for (let i = 0; i < attendanceRows.length; i++) {
      const row = attendanceRows[i] ?? [];
      const firstCell = (row[0] ?? "").trim().toLowerCase();
      if (!firstCell || firstCell === "member_id") continue;

      const id = parseMemberId(row[0] ?? "");
      const dateCell = (row[ATT_COL.date] ?? "").trim();
      const eventCell = (row[ATT_COL.event] ?? "").trim();
      if (!Number.isFinite(id) || dateCell !== today || eventCell !== eventName) continue;

      const paid_via = (row[ATT_COL.paidVia] ?? "").trim();
      const paid_amount =
        Number(String(row[ATT_COL.amount] ?? "").replace(/[^0-9.]/g, "")) || 0;
      const type = (row[ATT_COL.type] ?? "").trim();
      const comment = (row[ATT_COL.comment] ?? "").trim();

      items.push({
        member_id: id,
        full_name: idToName.get(id) ?? `#${id}`,
        type,
        paid_via,
        paid_amount,
        comment,
        rowNumber: i + 1,
      });
    }

    return NextResponse.json({ today, event: eventName, items });
  } catch (error) {
    console.error("Checked-in-today error:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
