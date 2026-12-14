import { requireEnv } from "./env";

export const PRO_PRIVATES_SPREADSHEET_ID = process.env.SHEET_ID_WEEKEND_PRIVATES ?? "";

// Passcodes are read per request and have no hardcoded fallback.
export function getProPrivatesPasscode(): string {
  return requireEnv("PRO_PRIVATES_PASSCODE");
}
export function getProPrivatesIfPasscode(): string {
  return process.env.PRO_PRIVATES_IF_PASSCODE?.trim()
    ? requireEnv("PRO_PRIVATES_IF_PASSCODE")
    : requireEnv("PRO_PRIVATES_PRO_PASSCODE");
}
export function getProPrivatesHaroldPasscode(): string {
  return requireEnv("PRO_PRIVATES_HAROLD_PASSCODE");
}
export function getProPrivatesKristenPasscode(): string {
  return requireEnv("PRO_PRIVATES_KRISTEN_PASSCODE");
}
export const PRO_PRIVATES_PRO_SESSION_MAX_AGE = 60 * 60 * 24 * 365 * 10; // 10 years
export const PRO_PRIVATES_AUTH_COOKIE_NAME = "pro_privates_auth";
