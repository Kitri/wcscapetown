import { requireEnv } from "./env";

// Resolved per request (never at module load) so `next build` works without secrets
// and a misconfigured deploy fails loudly.
export function getClassRegSheetId(): string {
  return requireEnv("SHEET_ID_CLASS_REG_AUTOMATED");
}

export function getCheckinPasscode(): string {
  return requireEnv("CHECKIN_PASSCODE");
}

export const CHECKIN_EVENT_NAME = "Monday Class + Social";

export const CHECKIN_AUTH_COOKIE_NAME = "checkin_auth";

// Live teaching roster (separate spreadsheet). Column A = date (yyyy-mm-dd),
// C-F = class teachers, G = newcomer teacher. Must be shared with the service account.
export function getRosterSpreadsheetId(): string {
  return requireEnv("SHEET_ID_TEACHING_ROSTER");
}

