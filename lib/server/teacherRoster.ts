import { tabs, range } from "@/lib/server/sheetTabs";
import { getSheetValues } from "@/lib/googleSheets";
import {
  getClassRegSheetId,
  getRosterSpreadsheetId,
} from "@/lib/server/checkinConfig";

export type TeacherRole = "teacher" | "newcomer teacher";

const TEACHERS_TTL_MS = 60 * 1000;
const ROSTER_TTL_MS = 30 * 1000; // roster changes on the day, keep this short

type TeacherDirectory = {
  // member_id -> normalised roster names for that person
  byMember: Map<number, Set<string>>;
  // every name listed in the Teachers tab (incl. rows with no member_id, e.g. guests)
  known: Set<string>;
};

let teachersCache: { ts: number; value: TeacherDirectory } | null = null;
let rosterCache: { ts: number; rows: string[][] } | null = null;

export function clearTeacherRosterCache(): void {
  teachersCache = null;
  rosterCache = null;
}

// "Michael E", "MichaelE" and " michael e " all normalise to "michaele".
export function normalizeRosterName(raw: string): string {
  return (raw ?? "")
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z]/g, "");
}

// Split a roster cell into names: "Elaine, Michael R", "Elaine and Priyanka",
// "Priyanka (Co-teaching)". "None"/blank cells give no names.
export function splitRosterCell(raw: string): string[] {
  const cleaned = (raw ?? "").replace(/\([^)]*\)/g, " ");
  return cleaned
    .split(/,|&|\/|\band\b/i)
    .map((t) => t.trim())
    .filter((t) => t && !/^(none|n\/a|-+|—+)$/i.test(t));
}

async function loadTeacherDirectory(): Promise<TeacherDirectory> {
  if (teachersCache && Date.now() - teachersCache.ts < TEACHERS_TTL_MS) {
    return teachersCache.value;
  }

  // Teachers tab in the check-in DB: A = member_id, B = roster name(s) (comma separated)
  const rows = await getSheetValues(getClassRegSheetId(), range(tabs.classRegTeachers(), "A:B"));
  const byMember = new Map<number, Set<string>>();
  const known = new Set<string>();

  for (const row of rows) {
    const idRaw = (row[0] ?? "").trim();
    if (idRaw.toLowerCase() === "member_id") continue;

    const names = (row[1] ?? "")
      .split(",")
      .map(normalizeRosterName)
      .filter(Boolean);
    if (names.length === 0) continue;
    names.forEach((n) => known.add(n));

    const id = Number(idRaw.replace(/[^0-9]/g, ""));
    if (!idRaw || !Number.isFinite(id)) continue;

    const set = byMember.get(id) ?? new Set<string>();
    names.forEach((n) => set.add(n));
    byMember.set(id, set);
  }

  const value = { byMember, known };
  teachersCache = { ts: Date.now(), value };
  return value;
}

async function loadRosterRows(): Promise<string[][]> {
  if (rosterCache && Date.now() - rosterCache.ts < ROSTER_TTL_MS) {
    return rosterCache.rows;
  }
  const rows = await getSheetValues(
    getRosterSpreadsheetId(),
    range(tabs.roster(), "A:G")
  );
  rosterCache = { ts: Date.now(), rows };
  return rows;
}

// Names in a cell, or null if the cell contains anything that is not a known
// teacher name (a note, a guest teacher, ...). We never guess: an unrecognised
// cell grants nobody free entry.
function parseCell(raw: string, known: Set<string>): Set<string> | null {
  const out = new Set<string>();
  for (const token of splitRosterCell(raw)) {
    const n = normalizeRosterName(token);
    if (!n || !known.has(n)) return null;
    out.add(n);
  }
  return out;
}

// This member's role in one roster row, or null if they are not on it.
function roleInRow(
  row: string[],
  myNames: Set<string>,
  known: Set<string>
): TeacherRole | null {
  let role: TeacherRole | null = null;
  const dateISO = (row[0] ?? "").trim();
  // C-F: class teachers (level 1/2 primary + assistant); G: newcomer teacher
  for (let col = 2; col <= 6; col++) {
    const names = parseCell(row[col] ?? "", known);
    if (names === null) {
      console.warn(
        `Teaching roster ${dateISO}: ignoring unrecognised cell in column ${col + 1}`
      );
      continue;
    }
    if ([...names].some((n) => myNames.has(n))) {
      if (col === 6) return "newcomer teacher";
      role = "teacher";
    }
  }
  return role;
}

/**
 * Is this member teaching on the given date, according to the live roster?
 * Cheap for everyone else: members not listed in the Teachers tab never
 * trigger a roster read.
 */
export async function getTeacherRoleForDate(
  memberId: number,
  dateISO: string
): Promise<TeacherRole | null> {
  const directory = await loadTeacherDirectory();
  const myNames = directory.byMember.get(memberId);
  if (!myNames) return null;

  let role: TeacherRole | null = null;
  for (const row of await loadRosterRows()) {
    if ((row[0] ?? "").trim() !== dateISO) continue;
    const r = roleInRow(row, myNames, directory.known);
    if (r === "newcomer teacher") return r;
    role = role ?? r;
  }
  return role;
}

/**
 * Every rostered teaching date for this member in the month of `monthISO`
 * ("yyyy-mm"), oldest first. Used to price a monthly pass bought before the
 * teaching nights happen.
 */
export async function getTeachingDatesInMonth(
  memberId: number,
  monthISO: string
): Promise<{ date: string; role: TeacherRole }[]> {
  const directory = await loadTeacherDirectory();
  const myNames = directory.byMember.get(memberId);
  if (!myNames) return [];

  const byDate = new Map<string, TeacherRole>();
  for (const row of await loadRosterRows()) {
    const date = (row[0] ?? "").trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !date.startsWith(monthISO)) continue;
    const role = roleInRow(row, myNames, directory.known);
    if (role && byDate.get(date) !== "newcomer teacher") byDate.set(date, role);
  }
  return [...byDate.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, role]) => ({ date, role }));
}
