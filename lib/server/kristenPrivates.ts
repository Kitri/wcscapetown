import { createHash, randomInt } from "crypto";
import { cookies } from "next/headers";
import {
  appendToSheet,
  ensureSheetTab,
  getSheetValues,
  updateSheetValues,
} from "@/lib/googleSheets";
import { KRISTEN_INTENSIVE_SHEET_ID } from "./kristenIntensiveConfig";
import {
  PRO_PRIVATES_KRISTEN_PASSCODE,
  PRO_PRIVATES_PASSCODE,
} from "./proPrivatesConfig";
import {
  DAY_BY_KEY,
  PublicSlot,
  RATE_USD,
  RateInfo,
  SLOTS,
  SLOT_BY_ID,
  StateInputs,
  computeStates,
} from "@/lib/kristenPrivates/shared";

// Private lessons live in a tab of the same spreadsheet as the intensive registrations.
// The tab is created (with headers) on first use if it doesn't exist.
//
// Columns:
//  A Created At | B Code | C Type | D Date | E Start | F End | G First Name | H Surname
//  I Cellphone | J Email | K Status | L Updated At | M Location | N Notes
//
// Type:   booking = a lesson a student booked (one row per slot)
//         break   = Kristen marked the slot as a break
//         open    = Kristen released an automatic break (slot stays bookable)
//         venue   = address for a whole day (Date + Location)
// Status: active | cancelled | cancelled by kristen
//
// Location on a booking row overrides the day's venue for that person.

export const KRISTEN_PRIVATES_TAB = process.env.KRISTEN_PRIVATES_SHEET_TAB ?? "Kristen Privates";
const SHEET_ID = process.env.SHEET_ID_KRISTEN_PRIVATES ?? KRISTEN_INTENSIVE_SHEET_ID;
const RANGE = `'${KRISTEN_PRIVATES_TAB}'!A:N`;
const HEADERS = [
  "Created At",
  "Code",
  "Type",
  "Date",
  "Start",
  "End",
  "First Name",
  "Surname",
  "Cellphone",
  "Email",
  "Status",
  "Updated At",
  "Location",
  "Notes",
];

export type EntryType = "booking" | "break" | "open" | "venue";

export type Entry = {
  rowNumber: number;
  createdAt: string;
  code: string;
  type: EntryType;
  dateKey: string;
  start: string;
  end: string;
  firstName: string;
  surname: string;
  phone: string;
  email: string;
  status: string;
  updatedAt: string;
  location: string;
  notes: string;
  slotId: string;
};

function nowStamp(): string {
  return new Date().toISOString();
}

let tabReady = false;
async function ensureTab() {
  if (tabReady) return;
  await ensureSheetTab(SHEET_ID, KRISTEN_PRIVATES_TAB, HEADERS);
  tabReady = true;
}

export async function loadEntries(): Promise<Entry[]> {
  await ensureTab();
  const rows = await getSheetValues(SHEET_ID, RANGE);
  const out: Entry[] = [];
  rows.forEach((r, i) => {
    if (i === 0) return; // header
    const cell = (n: number) => String(r[n] ?? "").trim();
    const type = cell(2).toLowerCase() as EntryType;
    if (!["booking", "break", "open", "venue"].includes(type)) return;
    const dateKey = cell(3);
    const start = cell(4);
    out.push({
      rowNumber: i + 1,
      createdAt: cell(0),
      code: cell(1).toUpperCase(),
      type,
      dateKey,
      start,
      end: cell(5),
      firstName: cell(6),
      surname: cell(7),
      phone: cell(8),
      email: cell(9),
      status: cell(10).toLowerCase() || "active",
      updatedAt: cell(11),
      location: cell(12),
      notes: cell(13),
      slotId: `${dateKey}_${start}`,
    });
  });
  return out;
}

export type Derived = {
  bookings: Map<string, Entry>; // slotId -> winning active booking (earliest row)
  manualBreaks: Map<string, Entry>;
  released: Map<string, Entry>;
  venues: Map<string, Entry>; // dateKey -> latest active venue
};

export function derive(entries: Entry[]): Derived {
  const d: Derived = {
    bookings: new Map(),
    manualBreaks: new Map(),
    released: new Map(),
    venues: new Map(),
  };
  for (const e of entries) {
    if (e.status !== "active") continue;
    if (e.type === "venue") {
      d.venues.set(e.dateKey, e);
      continue;
    }
    if (!SLOT_BY_ID.has(e.slotId)) continue;
    const map = e.type === "booking" ? d.bookings : e.type === "break" ? d.manualBreaks : d.released;
    if (!map.has(e.slotId)) map.set(e.slotId, e);
  }
  return d;
}

export function stateInputs(d: Derived, excludeCode?: string): StateInputs {
  const booked = new Set<string>();
  for (const [id, e] of d.bookings) if (e.code !== excludeCode) booked.add(id);
  return {
    booked,
    manualBreaks: new Set(d.manualBreaks.keys()),
    released: new Set(d.released.keys()),
  };
}

export function publicSlots(d: Derived, code?: string): PublicSlot[] {
  return SLOTS.map((s) => {
    const b = d.bookings.get(s.id);
    const mine = !!code && b?.code === code;
    return {
      id: s.id,
      takenByOther: !!b && !mine,
      manualBreak: d.manualBreaks.has(s.id),
      released: d.released.has(s.id),
      mine,
    };
  });
}

export function bookingRowsForCode(entries: Entry[], code: string): Entry[] {
  return entries.filter((e) => e.type === "booking" && e.code === code);
}

export function locationFor(d: Derived, row: Entry): string {
  if (row.location) return row.location;
  const venue = d.venues.get(row.dateKey)?.location;
  if (venue) return venue;
  const day = DAY_BY_KEY.get(row.dateKey);
  return `${day?.venueHint ?? "Cape Town"}. The full address will be shared here closer to the time.`;
}

// ── Writes ────────────────────────────────────────────────────────────────

type NewRow = {
  code: string;
  type: EntryType;
  dateKey: string;
  start?: string;
  end?: string;
  firstName?: string;
  surname?: string;
  phone?: string;
  email?: string;
  location?: string;
  notes?: string;
};

export async function appendRows(rows: NewRow[]) {
  if (rows.length === 0) return;
  await ensureTab();
  const t = nowStamp();
  await appendToSheet(
    SHEET_ID,
    RANGE,
    rows.map((r) => [
      t,
      r.code,
      r.type,
      r.dateKey,
      r.start ?? "",
      r.end ?? "",
      r.firstName ?? "",
      r.surname ?? "",
      r.phone ?? "",
      r.email ?? "",
      "active",
      t,
      r.location ?? "",
      r.notes ?? "",
    ])
  );
}

export async function setStatus(rowNumber: number, status: string) {
  await updateSheetValues(SHEET_ID, `'${KRISTEN_PRIVATES_TAB}'!K${rowNumber}:L${rowNumber}`, [
    [status, nowStamp()],
  ]);
}

export async function setLocation(rowNumber: number, location: string) {
  await updateSheetValues(SHEET_ID, `'${KRISTEN_PRIVATES_TAB}'!M${rowNumber}`, [[location]]);
}

export async function setContact(
  rowNumber: number,
  c: { firstName: string; surname: string; phone: string; email: string }
) {
  await updateSheetValues(SHEET_ID, `'${KRISTEN_PRIVATES_TAB}'!G${rowNumber}:J${rowNumber}`, [
    [c.firstName, c.surname, c.phone, c.email],
  ]);
}

// ── Codes ─────────────────────────────────────────────────────────────────

const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I

export function generateCode(existing: Set<string>): string {
  for (;;) {
    let body = "";
    for (let i = 0; i < 6; i++) body += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
    const code = `KW-${body}`;
    if (!existing.has(code)) return code;
  }
}

// ── Input validation ──────────────────────────────────────────────────────

export type Contact = { firstName: string; surname: string; phone: string; email: string };

export function parseContact(data: Record<string, unknown>): Contact | { error: string } {
  const str = (v: unknown, max = 100) => (typeof v === "string" ? v.trim().slice(0, max) : "");
  const firstName = str(data.firstName);
  const surname = str(data.surname);
  const phone = str(data.phone, 30);
  const email = str(data.email, 200).toLowerCase();
  if (!firstName) return { error: "Please add your first name." };
  if (!surname) return { error: "Please add your surname." };
  const digits = phone.replace(/\D/g, "");
  if (!/^[+\d\s()-]+$/.test(phone) || digits.length < 9 || digits.length > 15) {
    return { error: "Please add a valid cellphone number so Kristen can reach you." };
  }
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "That email address doesn't look right." };
  }
  return { firstName, surname, phone, email };
}

export function parseSlotIds(v: unknown, max: number): string[] | { error: string } {
  if (!Array.isArray(v)) return { error: "Please choose at least one slot." };
  const ids = [...new Set(v.map((x) => String(x)))];
  if (ids.length === 0) return { error: "Please choose at least one slot." };
  if (ids.length > max) return { error: `You can book up to ${max} lessons at once.` };
  if (ids.some((id) => !SLOT_BY_ID.has(id))) return { error: "One of those slots doesn't exist." };
  return ids;
}

// ── Exchange rate ─────────────────────────────────────────────────────────

let cachedRate: { value: number; at: number } | null = null;
const FALLBACK_USD_ZAR = 18;

export async function getRateInfo(): Promise<RateInfo> {
  const override = Number(process.env.USD_TO_ZAR ?? "");
  let zarPerUsd = Number.isFinite(override) && override > 0 ? override : 0;

  if (!zarPerUsd) {
    if (cachedRate && Date.now() - cachedRate.at < 6 * 60 * 60 * 1000) {
      zarPerUsd = cachedRate.value;
    } else {
      try {
        const res = await fetch("https://open.er-api.com/v6/latest/USD", { cache: "no-store" });
        const data = (await res.json()) as { rates?: Record<string, number> };
        const v = Number(data?.rates?.ZAR);
        if (Number.isFinite(v) && v > 0) {
          zarPerUsd = v;
          cachedRate = { value: v, at: Date.now() };
        }
      } catch {
        // fall through to fallback
      }
      if (!zarPerUsd) zarPerUsd = cachedRate?.value ?? FALLBACK_USD_ZAR;
    }
  }

  return {
    usd: RATE_USD,
    zarPerUsd,
    zarRounded: Math.round((RATE_USD * zarPerUsd) / 10) * 10,
  };
}

// ── Kristen's schedule auth ───────────────────────────────────────────────

const AUTH_COOKIE = "kristen_privates_auth";

function validPasscodes(): string[] {
  const list = [process.env.KRISTEN_PRIVATES_PASSCODE ?? PRO_PRIVATES_KRISTEN_PASSCODE];
  // The site admin passcode also works, but only when it's set explicitly (not the code default).
  if (process.env.PRO_PRIVATES_PASSCODE) list.push(PRO_PRIVATES_PASSCODE);
  return list.filter(Boolean);
}

function tokenFor(passcode: string): string {
  return createHash("sha256").update(`kristen-privates:${passcode}`).digest("hex");
}

export function tokenForPasscode(passcode: string): string | null {
  return validPasscodes().includes(passcode) ? tokenFor(passcode) : null;
}

export async function isScheduleAuthed(): Promise<boolean> {
  const jar = await cookies();
  const v = jar.get(AUTH_COOKIE)?.value;
  if (!v) return false;
  return validPasscodes().some((p) => tokenFor(p) === v);
}

export const KRISTEN_PRIVATES_AUTH_COOKIE = AUTH_COOKIE;

// ── Full schedule for Kristen ─────────────────────────────────────────────

export async function buildSchedule() {
  const entries = await loadEntries();
  const d = derive(entries);
  const states = computeStates(stateInputs(d));
  const slots = SLOTS.map((s) => {
    const b = d.bookings.get(s.id);
    return {
      id: s.id,
      dateKey: s.dateKey,
      start: s.start,
      end: s.end,
      state: states[s.id],
      released: d.released.has(s.id),
      booking: b
        ? {
            rowNumber: b.rowNumber,
            code: b.code,
            firstName: b.firstName,
            surname: b.surname,
            phone: b.phone,
            email: b.email,
            location: b.location,
            createdAt: b.createdAt,
          }
        : null,
    };
  });
  const venues: Record<string, string> = {};
  for (const [k, e] of d.venues) venues[k] = e.location;
  return { slots, venues, rate: await getRateInfo() };
}
