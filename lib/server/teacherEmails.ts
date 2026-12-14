import { getSheetValues } from "@/lib/googleSheets";
import { ROSTER_SPREADSHEET_ID } from "@/lib/server/checkinConfig";

// "Teachers" tab in the Teaching Roster spreadsheet:
// A = first name, B = surname, C = main role, D = email.
// Current teachers are listed above the row whose column A says "Archive";
// everyone from that row down is a past teacher and is ignored.
const TEACHERS_RANGE = "Teachers!A:D";
const TTL_MS = 60 * 1000;

let cache: { ts: number; emails: Set<string> } | null = null;

export function clearTeacherEmailCache(): void {
  cache = null;
}

export async function getCurrentTeacherEmails(): Promise<Set<string>> {
  if (cache && Date.now() - cache.ts < TTL_MS) return cache.emails;

  const rows = await getSheetValues(ROSTER_SPREADSHEET_ID, TEACHERS_RANGE);
  const emails = new Set<string>();
  for (const row of rows) {
    if ((row[0] ?? "").trim().toLowerCase() === "archive") break;
    const email = (row[3] ?? "").trim().toLowerCase();
    if (email.includes("@")) emails.add(email);
  }

  cache = { ts: Date.now(), emails };
  return emails;
}

export async function isCurrentTeacherEmail(email: string): Promise<boolean> {
  const normalised = (email ?? "").trim().toLowerCase();
  if (!normalised) return false;
  return (await getCurrentTeacherEmails()).has(normalised);
}
