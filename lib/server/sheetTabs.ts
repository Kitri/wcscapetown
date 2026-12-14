import { requireEnv } from "@/lib/server/env";

/**
 * Tab names for the spreadsheets the website uses. All come from environment variables
 * (no fallbacks), read per request so `next build` works without them.
 * Names shared with the expense-claims work: TEACHERS_TAB, TEACHER_FUND_TAB, ROSTER_SHEET_TAB.
 */
export const tabs = {
  // Class registration (automated) — SHEET_ID_CLASS_REG_AUTOMATED
  classRegMembers: () => requireEnv("CLASS_REG_MEMBERS_TAB"), // All_members
  classRegAttendance: () => requireEnv("CLASS_REG_ATTENDANCE_TAB"), // Attendance
  classRegFreeEntry: () => requireEnv("CLASS_REG_FREE_ENTRY_TAB"), // Free Entry
  classRegTeachers: () => requireEnv("CLASS_REG_TEACHERS_TAB"), // Teachers (member_id -> roster names)
  classRegCosts: () => requireEnv("CLASS_REG_COSTS_TAB"), // Costs
  classRegCheckinReverted: () => requireEnv("CLASS_REG_CHECKIN_REVERTED_TAB"), // Check in reverted

  // Teaching Roster — SHEET_ID_TEACHING_ROSTER
  roster: () => requireEnv("ROSTER_SHEET_TAB"), // Teaching Roster
  teachers: () => requireEnv("TEACHERS_TAB"), // Teachers (current teachers, emails, aliases)
  teacherFund: () => requireEnv("TEACHER_FUND_TAB"), // Teacher Fund

  // Kristen Workshop — SHEET_ID_KRISTEN_INTENSIVE
  kristenWorkshop: () => requireEnv("KRISTEN_WORKSHOP_TAB"), // Kristen Workshop
  kristenPrivates: () => requireEnv("KRISTEN_PRIVATES_SHEET_TAB"), // Kristen Privates
};

/** A1 range on a tab, e.g. range("Free Entry", "A:F") -> "'Free Entry'!A:F". */
export function range(tab: string, cells?: string): string {
  const quoted = `'${tab.replace(/'/g, "''")}'`;
  return cells ? `${quoted}!${cells}` : quoted;
}
