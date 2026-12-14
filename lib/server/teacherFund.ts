import { getSheetValues } from "@/lib/googleSheets";
import { requireEnv } from "@/lib/server/env";

const getRosterSpreadsheetId = () => requireEnv("SHEET_ID_TEACHING_ROSTER");
import { range, tabs } from "@/lib/server/sheetTabs";

// Teaching Roster spreadsheet (SHEET_ID_TEACHING_ROSTER); tab names from TEACHERS_TAB
// and TEACHER_FUND_TAB:
//
// "Teachers" tab: A = first name, B = surname, C = main role, D = email, E = alias.
//   Current teachers are listed above the row whose column A says "Archive".
//   The alias is the name used on the roster and in the Teacher Fund tab
//   (first name, or first name + surname initial when names clash, e.g. "Michael E").
//
// "Teacher Fund" tab: a header row with "Teacher" (the alias) and "Current balance"
//   (e.g. "R1,521.00") columns. Columns are found by header name, not letter, so the
//   tab keeps working when columns move. Teacher rows start under the header and end
//   at the first blank cell in the Teacher column (other tables sit further down/right).
//   See "Teacher Fund Rules.md" in the Teachers-shared > Claude Context Drive folder.
const TEACHERS_TTL_MS = 60 * 1000;

export type CurrentTeacher = {
  firstName: string;
  surname: string;
  email: string;
  alias: string;
};

let teachersCache: { ts: number; teachers: CurrentTeacher[] } | null = null;

export function clearTeacherFundCache(): void {
  teachersCache = null;
}

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

// Aliases are matched as written, ignoring case and extra spaces: "Michael E" = "michael  e".
export const normalizeAlias = (s: string | undefined) => norm(s);

async function loadCurrentTeachers(): Promise<CurrentTeacher[]> {
  if (teachersCache && Date.now() - teachersCache.ts < TEACHERS_TTL_MS) return teachersCache.teachers;

  const rows = await getSheetValues(getRosterSpreadsheetId(), range(tabs.teachers(), "A:E"));
  const teachers: CurrentTeacher[] = [];
  for (const row of rows) {
    if (norm(row[0]) === "archive") break;
    const email = norm(row[3]);
    if (!email.includes("@")) continue; // title and header rows
    teachers.push({
      firstName: (row[0] ?? "").trim(),
      surname: (row[1] ?? "").trim(),
      email,
      alias: (row[4] ?? "").trim(),
    });
  }

  teachersCache = { ts: Date.now(), teachers };
  return teachers;
}

/**
 * The current teacher with this email AND first name AND surname (case-insensitive),
 * or null. Matching on the name too means a teacher booking for their partner with
 * their own email does not get the fund option for the partner.
 */
export async function findCurrentTeacher(
  email: string,
  firstName: string,
  surname: string
): Promise<CurrentTeacher | null> {
  const e = norm(email);
  const f = norm(firstName);
  const s = norm(surname);
  if (!e || !f || !s) return null;
  const teachers = await loadCurrentTeachers();
  return teachers.find((t) => t.email === e && norm(t.firstName) === f && norm(t.surname) === s) ?? null;
}

/** "R1,521.00", "1521", "-R50.00", "(R50.00)" -> cents. null when the cell is not a number. */
export function parseRandsToCents(raw: string | undefined): number | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  const negative = s.startsWith("-") || (s.startsWith("(") && s.endsWith(")")) || /^R\s*-/.test(s);
  const digits = s.replace(/[^0-9.]/g, "");
  if (!digits || !/^\d*\.?\d*$/.test(digits)) return null;
  const value = Math.round(parseFloat(digits) * 100);
  if (!Number.isFinite(value)) return null;
  return negative ? -value : value;
}

/**
 * Current teacher fund balance in cents for this alias (the "Current balance" column of
 * the Teacher Fund tab), read fresh every time. null when the alias is not in the
 * balances table or the balance is blank. Throws if the header row can't be found.
 */
export async function getTeacherFundBalanceCents(alias: string): Promise<number | null> {
  const target = normalizeAlias(alias);
  if (!target) return null;
  const rows = await getSheetValues(getRosterSpreadsheetId(), range(tabs.teacherFund()));

  const headerIndex = rows.findIndex((r) => r.some((c) => norm(c) === "current balance"));
  if (headerIndex === -1) throw new Error('Teacher Fund tab: no "Current balance" header found');
  const header = rows[headerIndex];
  const balanceCol = header.findIndex((c) => norm(c) === "current balance");
  const teacherCol = header.findIndex((c) => norm(c) === "teacher");
  if (teacherCol === -1 || teacherCol > balanceCol) {
    throw new Error('Teacher Fund tab: no "Teacher" header before "Current balance"');
  }

  for (const row of rows.slice(headerIndex + 1)) {
    const name = norm(row[teacherCol]);
    if (!name) break; // end of the balances table
    if (name === target) return parseRandsToCents(row[balanceCol]);
  }
  return null;
}
