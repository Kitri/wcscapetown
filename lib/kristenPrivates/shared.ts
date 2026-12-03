// Kristen Wallace private lessons, December 2026.
// Shared between the server (validation) and the browser (slot picker), so it must
// not import anything server-only.

export const LESSON_MINUTES = 45;
export const GAP_MINUTES = 5;
/** After this many lessons in a row, the next adjoining slot becomes a break. */
export const MAX_CONSECUTIVE = 4;
export const RATE_USD = 90;
export const MAX_SLOTS_PER_BOOKING = 10;

export type DayDef = {
  dateKey: string;
  weekday: string;
  label: string; // "Monday 14 December"
  shortLabel: string; // "Mon 14 Dec"
  venueHint: string; // public, shown before an address is set
  windows: Array<[string, string]>; // availability windows, HH:MM local (SAST)
  note?: string;
};

export const DAYS: DayDef[] = [
  {
    dateKey: "2026-12-14",
    weekday: "Monday",
    label: "Monday 14 December",
    shortLabel: "Mon 14 Dec",
    venueHint: "Havana Nights (to be confirmed)",
    windows: [["13:00", "18:00"]],
  },
  {
    dateKey: "2026-12-15",
    weekday: "Tuesday",
    label: "Tuesday 15 December",
    shortLabel: "Tue 15 Dec",
    venueHint: "Clovelly",
    windows: [["13:00", "21:00"]],
  },
  {
    dateKey: "2026-12-16",
    weekday: "Wednesday",
    label: "Wednesday 16 December",
    shortLabel: "Wed 16 Dec",
    venueHint: "Clovelly",
    windows: [
      ["13:00", "13:45"],
      ["18:00", "21:00"],
    ],
    note: "Group intensive 15:00–17:00",
  },
  {
    dateKey: "2026-12-17",
    weekday: "Thursday",
    label: "Thursday 17 December",
    shortLabel: "Thu 17 Dec",
    venueHint: "Clovelly",
    windows: [["13:00", "21:00"]],
  },
];

export type SlotDef = {
  id: string; // "2026-12-14_13:00"
  dateKey: string;
  start: string;
  end: string;
  startMinutes: number;
  endMinutes: number;
  windowIndex: number;
};

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function toHHMM(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function slotId(dateKey: string, start: string): string {
  return `${dateKey}_${start}`;
}

function buildSlots(): SlotDef[] {
  const slots: SlotDef[] = [];
  for (const day of DAYS) {
    day.windows.forEach(([from, to], windowIndex) => {
      let t = toMinutes(from);
      const end = toMinutes(to);
      while (t + LESSON_MINUTES <= end) {
        slots.push({
          id: slotId(day.dateKey, toHHMM(t)),
          dateKey: day.dateKey,
          start: toHHMM(t),
          end: toHHMM(t + LESSON_MINUTES),
          startMinutes: t,
          endMinutes: t + LESSON_MINUTES,
          windowIndex,
        });
        t += LESSON_MINUTES + GAP_MINUTES;
      }
    });
  }
  return slots;
}

export const SLOTS: SlotDef[] = buildSlots();
export const SLOT_BY_ID: Map<string, SlotDef> = new Map(SLOTS.map((s) => [s.id, s]));
export const DAY_BY_KEY: Map<string, DayDef> = new Map(DAYS.map((d) => [d.dateKey, d]));

export function slotsForDay(dateKey: string): SlotDef[] {
  return SLOTS.filter((s) => s.dateKey === dateKey);
}

/** Two slots are "in a row" when the second starts right after the first's gap. */
function isAdjacent(a: SlotDef, b: SlotDef): boolean {
  return a.dateKey === b.dateKey && b.startMinutes - a.endMinutes === GAP_MINUTES;
}

export type SlotState = "available" | "booked" | "break" | "auto-break";

export type StateInputs = {
  booked: Set<string>; // slot ids that are taken (by anyone, incl. a tentative selection)
  manualBreaks: Set<string>; // breaks Kristen set herself
  released: Set<string>; // auto-breaks Kristen chose to release
};

/**
 * Number of booked lessons in the unbroken run that would contain `id`
 * if `id` were booked too.
 */
export function runLengthIfBooked(id: string, booked: Set<string>): number {
  const slot = SLOT_BY_ID.get(id);
  if (!slot) return 0;
  const day = slotsForDay(slot.dateKey);
  const i = day.findIndex((s) => s.id === id);
  let count = 1;
  for (let j = i - 1; j >= 0 && isAdjacent(day[j], day[j + 1]) && booked.has(day[j].id); j--) count++;
  for (let j = i + 1; j < day.length && isAdjacent(day[j - 1], day[j]) && booked.has(day[j].id); j++) count++;
  return count;
}

/** State of a single slot. Booked always wins; then Kristen's own breaks; then releases; then the 4-in-a-row rule. */
export function slotState(id: string, inputs: StateInputs): SlotState {
  if (inputs.booked.has(id)) return "booked";
  if (inputs.manualBreaks.has(id)) return "break";
  if (inputs.released.has(id)) return "available";
  if (runLengthIfBooked(id, inputs.booked) > MAX_CONSECUTIVE) return "auto-break";
  return "available";
}

export function computeStates(inputs: StateInputs): Record<string, SlotState> {
  const out: Record<string, SlotState> = {};
  for (const s of SLOTS) out[s.id] = slotState(s.id, inputs);
  return out;
}

/**
 * Checks whether `wanted` can all be booked on top of `othersBooked`.
 * Returns the ids that are not bookable (empty = ok).
 */
export function findUnbookable(
  wanted: string[],
  othersBooked: Set<string>,
  manualBreaks: Set<string>,
  released: Set<string>
): string[] {
  const all = new Set([...othersBooked, ...wanted]);
  const bad: string[] = [];
  for (const id of wanted) {
    if (!SLOT_BY_ID.has(id) || othersBooked.has(id) || manualBreaks.has(id)) {
      bad.push(id);
      continue;
    }
    if (released.has(id)) continue;
    const without = new Set(all);
    without.delete(id);
    if (runLengthIfBooked(id, without) > MAX_CONSECUTIVE) bad.push(id);
  }
  return bad;
}

export function slotLabel(id: string): string {
  const s = SLOT_BY_ID.get(id);
  if (!s) return id;
  const day = DAY_BY_KEY.get(s.dateKey);
  return `${day?.shortLabel ?? s.dateKey}, ${s.start}–${s.end}`;
}

export function sortSlotIds(ids: string[]): string[] {
  const order = new Map(SLOTS.map((s, i) => [s.id, i]));
  return [...ids].sort((a, b) => (order.get(a) ?? 0) - (order.get(b) ?? 0));
}

export function formatDuration(lessons: number): string {
  const mins = lessons * LESSON_MINUTES;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

export function normalizeCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = cleaned.startsWith("KW") && cleaned.length === 8 ? cleaned.slice(2) : cleaned;
  return body.length === 6 ? `KW-${body}` : "";
}

/** Payload the public endpoints send to the browser: no names or numbers. */
export type PublicSlot = {
  id: string;
  takenByOther: boolean;
  manualBreak: boolean;
  released: boolean;
  mine: boolean;
};

export type RateInfo = {
  usd: number;
  zarPerUsd: number;
  zarRounded: number; // per lesson, nearest R10
};

export function zarFor(lessons: number, rate: RateInfo): number {
  return Math.round((lessons * rate.usd * rate.zarPerUsd) / 10) * 10;
}

export function formatRand(n: number): string {
  return `R${String(Math.round(n)).replace(/\B(?=(\d{3})+(?!\d))/g, " ")}`;
}
