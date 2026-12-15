import { createHash, randomInt } from "crypto";
import { cookies } from "next/headers";
import {
  appendToSheet,
  ensureSheetTab,
  getSheetValues,
  updateSheetValues,
} from "@/lib/googleSheets";
import { getKristenIntensiveSheetId } from "./kristenIntensiveConfig";
import {
  PRO_PRIVATES_KRISTEN_PASSCODE,
  PRO_PRIVATES_PASSCODE,
} from "./proPrivatesConfig";
import {
  ActorRole,
  BreakInput,
  DEFAULT_CONFIG,
  PlanItem,
  PlanLesson,
  PrivatesConfig,
  Pick,
  PublicAvailability,
  RateInfo,
  buildPlanWithAutoBreaks,
  dayDefs,
  findGaps,
  validateConfig,
  lessonState,
  maxBreakEnd,
  parseLessonId,
  toMinutes,
} from "@/lib/kristenPrivates/shared";

// Private lessons live in a tab of the same spreadsheet as the intensive registrations.
// The tab is created (with headers) on first use if it doesn't exist.
//
// Columns:
//  A Created At | B Code | C Type | D Date | E Start | F End | G First Name | H Surname
//  I Cellphone | J Email | K Status | L Updated At | M Location | N Notes
//
// Type:   booking = a lesson a student booked (one row per slot)
//         break   = one of Kristen's breaks; Start/End give its length
//         open    = Kristen released an automatic break (slot stays bookable)
//         venue   = address for a whole day (Date + Location)
//         settings = Kristen's settings as JSON in Notes (latest active row wins)
// Status: active | cancelled | cancelled by kristen | cancelled by admin
// Notes:  on a booking, a log of moves ("Moved from Tue 15 Dec, 13:00–13:45 by kristen")
//
// Location on a booking row overrides the day's venue for that person.

export const KRISTEN_PRIVATES_TAB = process.env.KRISTEN_PRIVATES_SHEET_TAB ?? "Kristen Privates";
// Read per request so a missing env var fails clearly at request time, not at build.
function getSheetId(): string {
  return process.env.SHEET_ID_KRISTEN_PRIVATES?.trim() || getKristenIntensiveSheetId();
}
const RANGE = `'${KRISTEN_PRIVATES_TAB}'!A:O`;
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
  "People",
];

export type EntryType = "booking" | "break" | "open" | "venue" | "settings";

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
  minutes: number; // lesson length (End − Start); 45 if End is missing
  people: number; // how many people share the lesson (1–4); 1 if blank
};

function nowStamp(): string {
  return new Date().toISOString();
}

let tabReady = false;
async function ensureTab() {
  if (tabReady) return;
  await ensureSheetTab(getSheetId(), KRISTEN_PRIVATES_TAB, HEADERS);
  // Tabs made before the People column existed: make sure its header is there.
  await updateSheetValues(getSheetId(), `'${KRISTEN_PRIVATES_TAB}'!O1`, [["People"]]);
  tabReady = true;
}

export const MAX_PEOPLE = 4;

function parsePeopleCell(v: string): number {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= MAX_PEOPLE ? n : 1;
}

function lessonMinutes(start: string, end: string): number {
  const m = toMinutes(end) - toMinutes(start);
  return Number.isFinite(m) && m >= 15 && m <= 240 ? m : 45;
}

export async function loadEntries(): Promise<Entry[]> {
  await ensureTab();
  const rows = await getSheetValues(getSheetId(), RANGE);
  const out: Entry[] = [];
  rows.forEach((r, i) => {
    if (i === 0) return; // header
    const cell = (n: number) => String(r[n] ?? "").trim();
    const type = cell(2).toLowerCase() as EntryType;
    if (!["booking", "break", "open", "venue", "settings"].includes(type)) return;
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
      minutes: lessonMinutes(start, cell(5)),
      people: parsePeopleCell(cell(14)),
    });
  });
  return out;
}

export type Derived = {
  bookings: Map<string, Entry>; // lesson id -> winning active booking (earliest row)
  breaks: Entry[]; // Kristen's active breaks
  released: Set<string>; // lesson ids whose automatic break Kristen released
  venues: Map<string, Entry>; // dateKey -> latest active venue
  config: PrivatesConfig;
  settingsRows: Entry[];
};

export function derive(entries: Entry[]): Derived {
  const d: Derived = {
    bookings: new Map(),
    breaks: [],
    released: new Set(),
    venues: new Map(),
    config: DEFAULT_CONFIG,
    settingsRows: [],
  };
  for (const e of entries) {
    if (e.status !== "active") continue;
    if (e.type === "settings") {
      d.settingsRows.push(e);
      try {
        const parsed = validateConfig(JSON.parse(e.notes));
        if (!("error" in parsed)) d.config = parsed;
      } catch {
        // ignore a broken settings row
      }
    } else if (e.type === "venue") d.venues.set(e.dateKey, e);
    else if (!parseLessonId(e.slotId)) continue;
    else if (e.type === "booking") {
      if (!d.bookings.has(e.slotId)) d.bookings.set(e.slotId, e);
    } else if (e.type === "break") d.breaks.push(e);
    else if (e.type === "open") d.released.add(e.slotId);
  }
  return d;
}

export function breakMinutes(e: Entry): number {
  const m = toMinutes(e.end) - toMinutes(e.start);
  return Number.isFinite(m) && m > 0 ? m : 45;
}

export function breakInputs(d: Derived): BreakInput[] {
  return d.breaks.map((e) => ({ key: String(e.rowNumber), dateKey: e.dateKey, start: e.start, minutes: breakMinutes(e) }));
}

export function planFor(d: Derived): { items: PlanItem[]; lessons: PlanLesson[] } {
  const refs = [...d.bookings.entries()].map(([id, e]) => ({ id, minutes: e.minutes }));
  const items = buildPlanWithAutoBreaks(d.config, refs, breakInputs(d), d.released);
  return { items, lessons: items.filter((i): i is PlanLesson => i.kind === "lesson") };
}

/** Booked lesson ids, optionally leaving out one booking code. */
export function bookedIds(d: Derived, excludeCode?: string): Set<string> {
  const out = new Set<string>();
  for (const [id, e] of d.bookings) if (e.code !== excludeCode) out.add(id);
  return out;
}

export function publicAvailability(d: Derived, code?: string): PublicAvailability {
  const others: PublicAvailability["others"] = [];
  const mine: PublicAvailability["mine"] = [];
  for (const [id, e] of d.bookings) (code && e.code === code ? mine : others).push({ id, minutes: e.minutes });
  return { others, mine, breaks: breakInputs(d), released: [...d.released] };
}

/**
 * Sheets has no transactions. After writing, call this with a fresh read: it returns
 * the lessons of `code` (among `ids`) that overlap an earlier row from someone else.
 */
export function lostToEarlier(entries: Entry[], code: string, ids: string[]): string[] {
  const active = entries.filter((e) => e.type === "booking" && e.status === "active");
  const mine = active.filter((e) => e.code === code && ids.includes(e.slotId));
  return mine
    .filter((m) =>
      active.some((o) => {
        if (o.code === code || o.dateKey !== m.dateKey || o.rowNumber > m.rowNumber) return false;
        const ms = toMinutes(m.start);
        const os = toMinutes(o.start);
        return ms < os + o.minutes + 5 && os < ms + m.minutes + 5;
      })
    )
    .map((m) => m.slotId);
}

/** Picks from a request body: ["2026-12-14_13:00", …] or [{ id, minutes }, …]. */
export function parsePicks(v: unknown, max: number): Pick[] | { error: string } {
  if (!Array.isArray(v) || v.length === 0) return { error: "Please choose at least one slot." };
  const picks: Pick[] = [];
  for (const x of v) {
    const id = typeof x === "string" ? x : String((x as { id?: unknown })?.id ?? "");
    const minutes = typeof x === "string" ? 45 : Math.round(Number((x as { minutes?: unknown })?.minutes ?? 45));
    if (!parseLessonId(id)) return { error: "One of those slots doesn't exist." };
    if (!picks.some((p) => p.id === id)) picks.push({ id, minutes });
  }
  if (picks.length > max) return { error: `You can book up to ${max} lessons at once.` };
  return picks.sort((a, b) => a.id.localeCompare(b.id));
}

export function bookingRowsForCode(entries: Entry[], code: string): Entry[] {
  return entries.filter((e) => e.type === "booking" && e.code === code);
}

export function locationFor(d: Derived, row: Entry): string {
  if (row.location) return row.location;
  const venue = d.venues.get(row.dateKey)?.location;
  if (venue) return venue;
  const day = dayDefs(d.config).find((x) => x.dateKey === row.dateKey);
  if (day?.address) return day.address;
  return `${day?.venueHint || "Cape Town"}. The full address will be shared on your booking page closer to the time.`;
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
  people?: number;
};

export async function appendRows(rows: NewRow[]) {
  if (rows.length === 0) return;
  await ensureTab();
  const t = nowStamp();
  await appendToSheet(
    getSheetId(),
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
      r.type === "booking" ? String(r.people ?? 1) : "",
    ])
  );
}

export async function setStatus(rowNumber: number, status: string) {
  await updateSheetValues(getSheetId(), `'${KRISTEN_PRIVATES_TAB}'!K${rowNumber}:L${rowNumber}`, [
    [status, nowStamp()],
  ]);
}

export async function setLocation(rowNumber: number, location: string) {
  await updateSheetValues(getSheetId(), `'${KRISTEN_PRIVATES_TAB}'!M${rowNumber}`, [[location]]);
}

export async function setContact(rowNumber: number, c: Contact) {
  await updateSheetValues(getSheetId(), `'${KRISTEN_PRIVATES_TAB}'!G${rowNumber}:J${rowNumber}`, [
    [c.firstName, c.surname, c.phone, c.email],
  ]);
  await updateSheetValues(getSheetId(), `'${KRISTEN_PRIVATES_TAB}'!O${rowNumber}`, [[String(c.people)]]);
}

/** True if a stored booking row differs from the submitted contact details. */
export function contactDiffers(r: Entry, c: Contact): boolean {
  return r.firstName !== c.firstName || r.surname !== c.surname || r.phone !== c.phone || r.email !== c.email || r.people !== c.people;
}

export async function setTimes(rowNumber: number, dateKey: string, start: string, end: string) {
  await updateSheetValues(getSheetId(), `'${KRISTEN_PRIVATES_TAB}'!D${rowNumber}:F${rowNumber}`, [[dateKey, start, end]]);
}

export async function setNotes(rowNumber: number, notes: string) {
  await updateSheetValues(getSheetId(), `'${KRISTEN_PRIVATES_TAB}'!N${rowNumber}`, [[notes]]);
  await updateSheetValues(getSheetId(), `'${KRISTEN_PRIVATES_TAB}'!L${rowNumber}`, [[nowStamp()]]);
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

export type Contact = { firstName: string; surname: string; phone: string; email: string; people: number };

export function parseContact(
  data: Record<string, unknown>,
  opts: { requireEmail?: boolean } = {}
): Contact | { error: string } {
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
  if (!email && opts.requireEmail) return { error: "Please add your email so we can send you your booking code." };
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return { error: "That email address doesn't look right." };
  }
  const people = data.people === undefined || data.people === "" ? 1 : Math.round(Number(data.people));
  if (!Number.isFinite(people) || people < 1 || people > MAX_PEOPLE) {
    return { error: `A lesson can be for 1 to ${MAX_PEOPLE} people.` };
  }
  return { firstName, surname, phone, email, people };
}


// ── Exchange rate ─────────────────────────────────────────────────────────

let cachedRate: { value: number; at: number } | null = null;
const FALLBACK_USD_ZAR = 18;

export async function getRateInfo(config: PrivatesConfig): Promise<RateInfo> {
  const rateUsd = config.rateUsd;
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
    usd: rateUsd,
    zarPerUsd,
    zarRounded: Math.round((rateUsd * zarPerUsd) / 10) * 10,
  };
}

// ── Kristen's schedule auth ───────────────────────────────────────────────

const AUTH_COOKIE = "kristen_privates_auth";

function validPasscodes(): Array<{ role: ActorRole; passcode: string }> {
  const list: Array<{ role: ActorRole; passcode: string }> = [
    { role: "kristen", passcode: process.env.KRISTEN_PRIVATES_PASSCODE ?? PRO_PRIVATES_KRISTEN_PASSCODE },
  ];
  // The site admin passcode also works, but only when it's set explicitly (not the code default).
  if (process.env.PRO_PRIVATES_PASSCODE) list.push({ role: "admin", passcode: PRO_PRIVATES_PASSCODE });
  return list.filter((p) => p.passcode);
}

function tokenFor(role: ActorRole, passcode: string): string {
  return `${role}.${createHash("sha256").update(`kristen-privates:${role}:${passcode}`).digest("hex")}`;
}

export function tokenForPasscode(passcode: string): string | null {
  const match = validPasscodes().find((p) => p.passcode === passcode);
  return match ? tokenFor(match.role, match.passcode) : null;
}

/** Who is logged in to the schedule page, if anyone. */
export async function getScheduleRole(): Promise<ActorRole | null> {
  const jar = await cookies();
  const v = jar.get(AUTH_COOKIE)?.value;
  if (!v) return null;
  return validPasscodes().find((p) => tokenFor(p.role, p.passcode) === v)?.role ?? null;
}

export const KRISTEN_PRIVATES_AUTH_COOKIE = AUTH_COOKIE;

// ── Full schedule for Kristen ─────────────────────────────────────────────

export async function buildSchedule(role: ActorRole) {
  const entries = await loadEntries();
  const d = derive(entries);
  const { items, lessons } = planFor(d);
  const booked = bookedIds(d);
  const out = items.map((it) => {
    if (it.kind === "break") {
      return {
        ...it,
        maxMinutes: maxBreakEnd(d.config, items, it.dateKey, it.startMinutes) - it.startMinutes,
      };
    }
    const b = d.bookings.get(it.id);
    const state = lessonState(it.id, lessons, booked, d.released, d.config.maxConsecutive);
    return {
      ...it,
      state,
      released: d.released.has(it.id),
      maxBreakMinutes: maxBreakEnd(d.config, items, it.dateKey, it.startMinutes) - it.startMinutes,
      booking: b
        ? {
            code: b.code,
            firstName: b.firstName,
            surname: b.surname,
            phone: b.phone,
            email: b.email,
            people: b.people,
            location: b.location,
            notes: b.notes,
          }
        : null,
    };
  });
  const venues: Record<string, string> = {};
  for (const [k, e] of d.venues) venues[k] = e.location;
  const withGaps = [...out, ...findGaps(d.config, items)].sort(
    (a, b) => a.dateKey.localeCompare(b.dateKey) || a.startMinutes - b.startMinutes
  );
  return { role, items: withGaps, venues, config: d.config, rate: await getRateInfo(d.config) };
}

/** "Moved from Tue 15 Dec, 13:00–13:45 by kristen" → readable note for the student. */
export function lastMove(notes: string): { from: string; by: ActorRole } | null {
  const all = [...notes.matchAll(/Moved from (.+?) by (kristen|admin)/g)];
  const m = all[all.length - 1];
  return m ? { from: m[1], by: m[2] as ActorRole } : null;
}

export function moveNote(existing: string, fromLabel: string, by: ActorRole): string {
  const note = `Moved from ${fromLabel} by ${by}`;
  return existing ? `${existing}; ${note}` : note;
}
