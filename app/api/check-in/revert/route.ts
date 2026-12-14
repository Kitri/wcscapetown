import { tabs, range } from "@/lib/server/sheetTabs";
import { NextResponse } from "next/server";
import {
  appendToSheet,
  deleteSheetRowByNumber,
  getSheetValues,
} from "@/lib/googleSheets";
import { parseZaDateISO } from "@/lib/zaDate";
import { getClassRegSheetId } from "@/lib/server/checkinConfig";
import { isCheckinAuthed } from "@/lib/server/checkinAuth";
import { ATT_COL, attendanceRange } from "@/lib/server/attendanceColumns";

type Payload = {
  member_id?: number;
  date?: string; // YYYY-MM-DD
  event?: string;
  revert_reason?: string;
  rowNumber?: number; // 1-based row number in Attendance
};

function parseMemberId(raw: string): number {
  const digits = raw.replace(/[^0-9]/g, "");
  if (!digits) return NaN;
  const id = Number(digits);
  return Number.isFinite(id) ? id : NaN;
}

export async function POST(request: Request) {
  try {
    if (!(await isCheckinAuthed())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = (await request.json()) as Payload;
    const member_id = Number(body.member_id);
    if (!Number.isFinite(member_id)) {
      return NextResponse.json({ error: "Invalid member_id" }, { status: 400 });
    }

    const dateISO = (body.date ?? "").trim();
    if (!dateISO || !parseZaDateISO(dateISO)) {
      return NextResponse.json({ error: "Invalid date" }, { status: 400 });
    }

    const event = (body.event ?? "").trim();
    if (!event) {
      return NextResponse.json({ error: "Invalid event" }, { status: 400 });
    }

    const revert_reason = (body.revert_reason ?? "").trim();
    if (!revert_reason) {
      return NextResponse.json({ error: "Revert reason is required" }, { status: 400 });
    }

    const attendanceRows = await getSheetValues(
      getClassRegSheetId(),
      attendanceRange()
    );

    let matchRow: string[] | null = null;
    let matchRowNumber = 0;

    const requestedRowNumber =
      body.rowNumber !== undefined ? Number(body.rowNumber) : NaN;

    if (Number.isFinite(requestedRowNumber) && requestedRowNumber >= 1) {
      const idx = requestedRowNumber - 1;
      const row = attendanceRows[idx];
      if (!row) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }

      const firstCell = (row[0] ?? "").trim().toLowerCase();
      if (!firstCell || firstCell === "member_id") {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }

      const id = parseMemberId(row[0] ?? "");
      const dateCell = (row[ATT_COL.date] ?? "").trim();
      const eventCell = (row[ATT_COL.event] ?? "").trim();

      if (id !== member_id || dateCell !== dateISO || eventCell !== event) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }

      matchRow = row;
      matchRowNumber = requestedRowNumber;
    } else {
      for (let i = 0; i < attendanceRows.length; i++) {
        const row = attendanceRows[i] ?? [];
        const firstCell = (row[0] ?? "").trim().toLowerCase();
        if (!firstCell || firstCell === "member_id") continue;

        const id = parseMemberId(row[0] ?? "");
        const dateCell = (row[ATT_COL.date] ?? "").trim();
        const eventCell = (row[ATT_COL.event] ?? "").trim();

        if (id === member_id && dateCell === dateISO && eventCell === event) {
          matchRow = row;
          matchRowNumber = i + 1; // 1-based
        }
      }

      if (!matchRow || !matchRowNumber) {
        return NextResponse.json({ error: "Not found" }, { status: 404 });
      }
    }

    // Move to "Check in reverted" sheet.
    await appendToSheet(getClassRegSheetId(), range(tabs.classRegCheckinReverted(), "A:I"), [
      // Keep the reverted sheet's own layout (no name column): A member_id, then C..I.
      [
        matchRow[ATT_COL.memberId] ?? "",
        ...matchRow.slice(ATT_COL.date, ATT_COL.reason + 1),
        revert_reason,
      ],
    ]);

    // Remove from Attendance sheet.
    await deleteSheetRowByNumber(
      getClassRegSheetId(),
      tabs.classRegAttendance(),
      matchRowNumber
    );

    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Check-in revert error:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
