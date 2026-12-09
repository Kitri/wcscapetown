// Kristen Wallace private lessons, December 2026.
// Shared between the server (validation) and the browser (slot picker), so it must
// not import anything server-only.
//
// How a day is laid out:
//   - Each availability window is filled with 45-min lessons, each followed by a
//     5-min changeover (so lessons start every 50 min).
//   - Booked lessons and Kristen's breaks are fixed blocks. Open lessons are
//     generated around them, so making a break shorter or longer shifts the open
//     lessons after it. Booked lessons never move unless Kristen/admin moves them.
//   - A break block starts where the next lesson would have started and lasts
//     `minutes`; the next lesson starts when the break ends.
//   - After `maxConsecutive` lessons in a row, an automatic break of
//     `autoBreakMinutes` is inserted (open lessons after it shift to fit), and
//     any other open lesson that would make the run longer can't be booked.
//     Kristen can release an automatic break or give it her own length.

export const LESSON_MINUTES = 45;
export const GAP_MINUTES = 5;
export const STEP_MINUTES = LESSON_MINUTES + GAP_MINUTES;
export const MAX_SLOTS_PER_BOOKING = 10;
export const DEFAULT_BREAK_MINUTES = 45;
export const MIN_BREAK_MINUTES = 10;

// ── Settings (editable by Kristen on the schedule page) ───────────────────

export type DayEvent = {
  title: string; // e.g. "All-level class"
  start: string; // HH:MM
  end: string; // HH:MM
  location?: string;
};

export type DayConfig = {
  dateKey: string; // YYYY-MM-DD
  venueHint: string; // public, shown on the booking page
  address?: string; // full address for booked students; blank = "shared closer to the time"
  windows: Array<[string, string]>; // availability windows, HH:MM local (SAST)
  note?: string; // shown between windows, e.g. "Group intensive 15:00–17:00"
  events?: DayEvent[]; // Kristen's other commitments that day (not bookable); shown on her schedule
};

export type PrivatesConfig = {
  rateUsd: number;
  maxConsecutive: number; // lessons in a row before an automatic break; 0 = off
  autoBreakMinutes: number; // length of an automatic break
  paypal: string; // PayPal email or link shown to students; blank = "Kristen will share"
  days: DayConfig[];
};

export const DEFAULT_CONFIG: PrivatesConfig = {
  rateUsd: 90,
  maxConsecutive: 4,
  autoBreakMinutes: 30,
  paypal: "",
  days: [
    {
      dateKey: "2026-12-14",
      venueHint: "Havana Nights",
      address: "Havana Nights, Plumstead",
      windows: [["13:00", "19:00"]],
      events: [
        { title: "All-level class", start: "19:30", end: "20:30", location: "Havana Nights" },
        { title: "Social", start: "20:30", end: "23:00", location: "Havana Nights" },
      ],
    },
    { dateKey: "2026-12-15", venueHint: "Clovelly", windows: [["13:00", "21:00"]] },
    {
      dateKey: "2026-12-16",
      venueHint: "Clovelly",
      windows: [["13:00", "13:45"]],
      events: [
        { title: "Group intensive", start: "15:00", end: "17:00", location: "Pinelands North Primary School" },
        { title: "Down to Earth Market? (tentative)", start: "18:00", end: "20:00" },
      ],
    },
    { dateKey: "2026-12-17", venueHint: "Clovelly", windows: [["13:00", "21:00"]] },
  ],
};

const DEFAULT_CONFIG_EVENTS: Record<string, DayEvent[]> = Object.fromEntries(
  DEFAULT_CONFIG.days.map((d) => [d.dateKey, d.events ?? []])
);
const DEFAULT_CONFIG_ADDRESS: Record<string, string | undefined> = Object.fromEntries(
  DEFAULT_CONFIG.days.map((d) => [d.dateKey, d.address])
);

export type DayDef = DayConfig & {
  weekday: string; // "Monday"
  label: string; // "Monday 14 December"
  shortLabel: string; // "Mon 14 Dec"
};

const WEEKDAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

export function dayLabels(dateKey: string): { weekday: string; label: string; shortLabel: string } {
  const [y, m, d] = dateKey.split("-").map(Number);
  const date = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const weekday = WEEKDAYS[date.getUTCDay()];
  const month = MONTHS[date.getUTCMonth()];
  return {
    weekday,
    label: `${weekday} ${date.getUTCDate()} ${month}`,
    shortLabel: `${weekday.slice(0, 3)} ${date.getUTCDate()} ${month.slice(0, 3)}`,
  };
}

export function dayDefs(config: PrivatesConfig): DayDef[] {
  return [...config.days]
    .sort((a, b) => a.dateKey.localeCompare(b.dateKey))
    .map((d) => ({ ...d, ...dayLabels(d.dateKey) }));
}

/** "14–17 December" style range for headings. */
export function dateRangeLabel(config: PrivatesConfig): string {
  const days = dayDefs(config);
  if (!days.length) return "";
  const first = days[0].label.split(" ");
  const last = days[days.length - 1].label.split(" ");
  if (days.length === 1) return `${first[1]} ${first[2]}`;
  return first[2] === last[2] ? `${first[1]}–${last[1]} ${last[2]}` : `${first[1]} ${first[2]} – ${last[1]} ${last[2]}`;
}

/** "Havana Nights: Mon · Clovelly: Tue, Wed, Thu" */
export function venueSummary(config: PrivatesConfig): string {
  const groups = new Map<string, string[]>();
  for (const d of dayDefs(config)) {
    const k = d.venueHint || "Cape Town";
    (groups.get(k) ?? groups.set(k, []).get(k)!).push(d.weekday.slice(0, 3));
  }
  if (groups.size === 1) return [...groups.keys()][0];
  return [...groups.entries()].map(([v, ds]) => `${v}: ${ds.join(", ")}`).join(" · ");
}

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Cleans up and checks settings sent from the schedule page. */
export function validateConfig(raw: unknown): PrivatesConfig | { error: string } {
  if (!raw || typeof raw !== "object") return { error: "Invalid settings." };
  const r = raw as Record<string, unknown>;
  const rateUsd = Number(r.rateUsd);
  if (!Number.isFinite(rateUsd) || rateUsd <= 0 || rateUsd > 10000) return { error: "Please enter a valid rate." };
  const maxConsecutive = Math.round(Number(r.maxConsecutive));
  if (!Number.isFinite(maxConsecutive) || maxConsecutive < 0 || maxConsecutive > 20)
    return { error: "Lessons in a row must be between 0 (no automatic breaks) and 20." };
  const paypal = String(r.paypal ?? "").trim().slice(0, 200);
  if (!Array.isArray(r.days) || r.days.length === 0) return { error: "Add at least one day." };
  if (r.days.length > 30) return { error: "That's a lot of days. Keep it to 30 or fewer." };

  const days: DayConfig[] = [];
  const seen = new Set<string>();
  for (const rd of r.days as Record<string, unknown>[]) {
    const dateKey = String(rd?.dateKey ?? "");
    if (!DATE_RE.test(dateKey)) return { error: "Every day needs a date." };
    const label = dayLabels(dateKey).label;
    if (seen.has(dateKey)) return { error: `${label} is in the list twice.` };
    seen.add(dateKey);
    const rawWindows = Array.isArray(rd.windows) ? (rd.windows as unknown[]) : [];
    const windows: Array<[string, string]> = [];
    for (const w of rawWindows) {
      const [a, b] = Array.isArray(w) ? w.map(String) : ["", ""];
      if (!TIME_RE.test(a) || !TIME_RE.test(b)) return { error: `Check the times on ${label}.` };
      if (toMinutes(b) - toMinutes(a) < LESSON_MINUTES)
        return { error: `${label}: ${a}–${b} is too short for a ${LESSON_MINUTES}-minute lesson.` };
      windows.push([a, b]);
    }
    if (!windows.length) return { error: `${label} needs at least one time window.` };
    windows.sort((x, y) => toMinutes(x[0]) - toMinutes(y[0]));
    for (let i = 1; i < windows.length; i++) {
      if (toMinutes(windows[i][0]) < toMinutes(windows[i - 1][1]))
        return { error: `${label}: the time windows overlap.` };
    }
    // Saved settings from before events existed: keep the default events for that date.
    const rawEvents = Array.isArray(rd.events)
      ? (rd.events as Record<string, unknown>[])
      : (DEFAULT_CONFIG_EVENTS[dateKey] ?? []);
    const events: DayEvent[] = [];
    for (const ev of rawEvents) {
      const title = String(ev?.title ?? "").trim().slice(0, 80);
      const start = String(ev?.start ?? "");
      const end = String(ev?.end ?? "");
      if (!title) return { error: `${label}: every commitment needs a name.` };
      if (!TIME_RE.test(start) || !TIME_RE.test(end) || toMinutes(end) <= toMinutes(start))
        return { error: `${label}: check the times for “${title}”.` };
      const clash = windows.find(([a, b]) => toMinutes(start) < toMinutes(b) && toMinutes(a) < toMinutes(end));
      if (clash) return { error: `${label}: “${title}” (${start}–${end}) overlaps the available time ${clash[0]}–${clash[1]}.` };
      const location = String(ev?.location ?? "").trim().slice(0, 120);
      events.push({ title, start, end, ...(location ? { location } : {}) });
    }
    events.sort((x, y) => toMinutes(x.start) - toMinutes(y.start));
    days.push({
      dateKey,
      venueHint: String(rd.venueHint ?? "").trim().slice(0, 120),
      // Saved settings from before addresses existed: keep the default address for that date.
      address:
        (rd.address === undefined ? DEFAULT_CONFIG_ADDRESS[dateKey] : String(rd.address ?? "").trim().slice(0, 200)) ||
        undefined,
      note: String(rd.note ?? "").trim().slice(0, 120) || undefined,
      windows,
      events,
    });
  }
  days.sort((a, b) => a.dateKey.localeCompare(b.dateKey));
  const autoBreakMinutes = r.autoBreakMinutes === undefined ? DEFAULT_CONFIG.autoBreakMinutes : Math.round(Number(r.autoBreakMinutes));
  if (!Number.isFinite(autoBreakMinutes) || autoBreakMinutes < MIN_BREAK_MINUTES || autoBreakMinutes > 120)
    return { error: `Automatic breaks must be between ${MIN_BREAK_MINUTES} and 120 minutes.` };
  return { rateUsd, maxConsecutive, autoBreakMinutes, paypal, days };
}

export function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return h * 60 + m;
}

export function toHHMM(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function lessonId(dateKey: string, start: string): string {
  return `${dateKey}_${start}`;
}

export function parseLessonId(id: string): { dateKey: string; start: string; end: string } | null {
  const m = id.match(/^(\d{4}-\d{2}-\d{2})_(\d{2}:\d{2})$/);
  if (!m) return null;
  return { dateKey: m[1], start: m[2], end: toHHMM(toMinutes(m[2]) + LESSON_MINUTES) };
}

// ── Timeline ──────────────────────────────────────────────────────────────

export type BreakInput = { key: string; dateKey: string; start: string; minutes: number; auto?: boolean };

export type PlanLesson = {
  kind: "lesson";
  id: string;
  dateKey: string;
  start: string;
  end: string;
  startMinutes: number;
  minutes: number; // lesson length (open lessons are always LESSON_MINUTES)
  windowIndex: number;
  booked: boolean;
};

export type PlanBreak = {
  kind: "break";
  key: string; // identifies the stored break (row number on the server)
  dateKey: string;
  start: string;
  end: string;
  startMinutes: number;
  endMinutes: number;
  minutes: number;
  windowIndex: number;
  auto?: boolean; // an automatic break (not stored); `key` is "auto:<lesson id>"
};

export type PlanItem = PlanLesson | PlanBreak;

function windowIndexFor(day: DayDef, startMinutes: number): number {
  return day.windows.findIndex(([a, b]) => startMinutes >= toMinutes(a) && startMinutes < toMinutes(b));
}

/** Lays out one day: booked lessons and breaks are fixed; open lessons fill the gaps. */
export function buildDay(day: DayDef, booked: BookedInput[], breaks: BreakInput[]): PlanItem[] {
  type Fixed = { start: number; end: number; item: PlanItem };
  const fixedAll: Fixed[] = [];
  const seen = new Set<string>();
  for (const b of booked) {
    if (seen.has(b.start)) continue;
    seen.add(b.start);
    const start = toMinutes(b.start);
    const minutes = b.minutes > 0 ? b.minutes : LESSON_MINUTES;
    fixedAll.push({
      start,
      end: start + minutes + GAP_MINUTES,
      item: {
        kind: "lesson",
        id: lessonId(day.dateKey, b.start),
        dateKey: day.dateKey,
        start: b.start,
        end: toHHMM(start + minutes),
        startMinutes: start,
        minutes,
        windowIndex: windowIndexFor(day, start),
        booked: true,
      },
    });
  }
  for (const b of breaks) {
    const start = toMinutes(b.start);
    const end = start + Math.max(1, b.minutes);
    fixedAll.push({
      start,
      end,
      item: {
        kind: "break",
        key: b.key,
        dateKey: day.dateKey,
        start: b.start,
        end: toHHMM(end),
        startMinutes: start,
        endMinutes: end,
        minutes: b.minutes,
        windowIndex: windowIndexFor(day, start),
        ...(b.auto ? { auto: true } : {}),
      },
    });
  }
  fixedAll.sort((a, b) => a.start - b.start);

  const out: PlanItem[] = [];
  const openLesson = (t: number, windowIndex: number): PlanLesson => ({
    kind: "lesson",
    id: lessonId(day.dateKey, toHHMM(t)),
    dateKey: day.dateKey,
    start: toHHMM(t),
    end: toHHMM(t + LESSON_MINUTES),
    startMinutes: t,
    minutes: LESSON_MINUTES,
    windowIndex,
    booked: false,
  });

  day.windows.forEach(([from, to], windowIndex) => {
    const ws = toMinutes(from);
    const we = toMinutes(to);
    let cursor = ws;
    for (const f of fixedAll.filter((x) => x.item.windowIndex === windowIndex)) {
      while (cursor + STEP_MINUTES <= f.start && cursor + LESSON_MINUTES <= we) {
        out.push(openLesson(cursor, windowIndex));
        cursor += STEP_MINUTES;
      }
      out.push(f.item);
      cursor = Math.max(cursor, f.end);
    }
    while (cursor + LESSON_MINUTES <= we) {
      out.push(openLesson(cursor, windowIndex));
      cursor += STEP_MINUTES;
    }
  });

  // A booked lesson outside the windows (e.g. after a settings change) still shows up.
  for (const f of fixedAll) if (f.item.windowIndex === -1 && f.item.kind === "lesson") out.push(f.item);
  return out.sort((a, b) => a.startMinutes - b.startMinutes);
}

/** A booked lesson: its id (date_start) and, if not the standard length, its minutes. */
export type BookedRef = string | { id: string; minutes: number };
export type BookedInput = { start: string; minutes: number };

export function buildPlan(config: PrivatesConfig, booked: Iterable<BookedRef>, breaks: BreakInput[]): PlanItem[] {
  const byDay = new Map<string, BookedInput[]>();
  for (const ref of booked) {
    const id = typeof ref === "string" ? ref : ref.id;
    const minutes = typeof ref === "string" ? LESSON_MINUTES : ref.minutes;
    const p = parseLessonId(id);
    if (p) (byDay.get(p.dateKey) ?? byDay.set(p.dateKey, []).get(p.dateKey)!).push({ start: p.start, minutes });
  }
  return dayDefs(config).flatMap((d) =>
    buildDay(
      d,
      byDay.get(d.dateKey) ?? [],
      breaks.filter((b) => b.dateKey === d.dateKey)
    )
  );
}

/**
 * Like buildPlan, but inserts an automatic break after every run of
 * `maxConsecutive` booked lessons, unless Kristen released that spot.
 */
export function buildPlanWithAutoBreaks(
  config: PrivatesConfig,
  bookedIds: Iterable<BookedRef>,
  breaks: BreakInput[],
  released: Set<string>
): PlanItem[] {
  const booked = [...bookedIds];
  const auto: BreakInput[] = [];
  let items = buildPlan(config, booked, breaks);
  if (config.maxConsecutive <= 0) return items;
  for (let pass = 0; pass < 50; pass++) {
    let added = false;
    for (const day of dayDefs(config)) {
      const dayItems = items.filter((i) => i.dateKey === day.dateKey);
      let run = 0;
      let prevLesson: PlanLesson | null = null;
      for (let j = 0; j < dayItems.length; j++) {
        const it = dayItems[j];
        if (it.kind !== "lesson") {
          run = 0;
          prevLesson = null;
          continue;
        }
        const adjacent = !!prevLesson && it.startMinutes === prevLesson.startMinutes + prevLesson.minutes + GAP_MINUTES;
        run = it.booked ? (adjacent ? run + 1 : 1) : 0;
        prevLesson = it;
        if (!it.booked || run < config.maxConsecutive) continue;

        // A full run ends here (unless the next lesson continues it).
        const breakStart = it.startMinutes + it.minutes + GAP_MINUTES;
        const next = dayItems[j + 1];
        if (next && next.startMinutes === breakStart && (next.kind === "break" || next.booked)) continue;
        const spotId = lessonId(day.dateKey, toHHMM(breakStart));
        if (released.has(spotId) || auto.some((a) => a.key === `auto:${spotId}`)) continue;
        const limit = maxBreakEnd(config, items, day.dateKey, breakStart);
        let minutes = Math.min(config.autoBreakMinutes, limit - breakStart);
        // If the time left after the break is too short for a lesson, the break takes it too.
        const breakEnd = breakStart + minutes;
        const limitIsBooking = dayItems.some(
          (x) => x.startMinutes === limit && ((x.kind === "lesson" && x.booked) || x.kind === "break")
        );
        const lessonFitsAfter = limitIsBooking ? breakEnd + STEP_MINUTES <= limit : breakEnd + LESSON_MINUTES <= limit;
        if (!lessonFitsAfter) minutes = limit - breakStart;
        if (minutes < GAP_MINUTES) continue;
        auto.push({ key: `auto:${spotId}`, dateKey: day.dateKey, start: toHHMM(breakStart), minutes, auto: true });
        added = true;
        break; // rebuild before looking further
      }
    }
    if (!added) break;
    items = buildPlan(config, booked, [...breaks, ...auto]);
  }
  return items;
}

export type PlanGap = {
  kind: "gap";
  dateKey: string;
  start: string;
  end: string;
  startMinutes: number;
  minutes: number;
  windowIndex: number;
};

/**
 * Free time Kristen can't teach in: stretches between lessons and breaks that are
 * too short for a lesson (e.g. before a lesson booked at an odd time).
 * The 5-min changeover after a lesson isn't counted.
 */
export function findGaps(config: PrivatesConfig, items: PlanItem[]): PlanGap[] {
  const gaps: PlanGap[] = [];
  for (const day of dayDefs(config)) {
    day.windows.forEach(([from], windowIndex) => {
      const inWindow = items
        .filter((it) => it.dateKey === day.dateKey && it.windowIndex === windowIndex)
        .sort((a, b) => a.startMinutes - b.startMinutes);
      let freeFrom = toMinutes(from);
      for (const it of inWindow) {
        const minutes = it.startMinutes - freeFrom;
        if (minutes >= GAP_MINUTES) {
          gaps.push({
            kind: "gap",
            dateKey: day.dateKey,
            start: toHHMM(freeFrom),
            end: it.start,
            startMinutes: freeFrom,
            minutes,
            windowIndex,
          });
        }
        freeFrom = Math.max(freeFrom, it.kind === "lesson" ? it.startMinutes + it.minutes + GAP_MINUTES : it.endMinutes);
      }
    });
  }
  return gaps;
}

/** Latest a break starting at `startMinutes` may end without hitting a booked lesson or the window end. */
export function maxBreakEnd(config: PrivatesConfig, items: PlanItem[], dateKey: string, startMinutes: number): number {
  const day = dayDefs(config).find((d) => d.dateKey === dateKey);
  if (!day) return startMinutes;
  const w = windowIndexFor(day, startMinutes);
  let limit = w >= 0 ? toMinutes(day.windows[w][1]) : startMinutes + DEFAULT_BREAK_MINUTES;
  for (const it of items) {
    if (it.dateKey !== dateKey || it.startMinutes <= startMinutes) continue;
    if ((it.kind === "lesson" && it.booked) || it.kind === "break") limit = Math.min(limit, it.startMinutes);
  }
  return limit;
}

// ── Student picks (45 or 60 min) ──────────────────────────────────────────

export const LESSON_LENGTHS = [45, 60];
export type Pick = { id: string; minutes: number };

/** What the public pages get: enough to lay out the day, but no names or numbers. */
export type PublicAvailability = {
  others: Pick[]; // lessons booked by other people
  breaks: BreakInput[]; // Kristen's own breaks
  released: string[]; // automatic breaks Kristen released
  mine: Pick[]; // this booking's lessons (when editing with a code)
};

/** The day as it would look with these picks booked (open times shift around them). */
export function tentativePlan(config: PrivatesConfig, avail: PublicAvailability, picks: Pick[]): PlanItem[] {
  return buildPlanWithAutoBreaks(config, [...avail.others, ...picks], avail.breaks, new Set(avail.released));
}

/** Longest a lesson starting at `startMinutes` could be before it runs into something (or the end of its window). */
export function roomFor(config: PrivatesConfig, items: PlanItem[], dateKey: string, startMinutes: number): number {
  const day = dayDefs(config).find((d) => d.dateKey === dateKey);
  if (!day) return 0;
  const w = day.windows.find(([a, b]) => startMinutes >= toMinutes(a) && startMinutes < toMinutes(b));
  if (!w) return 0;
  let limit = toMinutes(w[1]);
  for (const it of items) {
    if (it.dateKey !== dateKey || it.startMinutes <= startMinutes) continue;
    if (it.kind === "lesson" && it.booked) limit = Math.min(limit, it.startMinutes - GAP_MINUTES);
    if (it.kind === "break" && !it.auto) limit = Math.min(limit, it.startMinutes);
  }
  return limit - startMinutes;
}

/**
 * Checks a set of picks against the day. `keep` are lessons the person already holds
 * (allowed as they are). Returns the picks that can't be booked, with a reason.
 */
export function validatePicks(
  config: PrivatesConfig,
  avail: PublicAvailability,
  picks: Pick[],
  keep: Map<string, number> = new Map()
): Array<{ id: string; reason: string }> {
  const bad: Array<{ id: string; reason: string }> = [];
  const released = new Set(avail.released);
  const items = tentativePlan(config, avail, picks);
  const lessons = items.filter((i): i is PlanLesson => i.kind === "lesson");
  const bookedSet = new Set([...avail.others.map((o) => o.id), ...picks.map((p) => p.id)]);

  for (const pk of picks) {
    if (keep.get(pk.id) === pk.minutes) continue; // unchanged lesson they already hold
    const p = parseLessonId(pk.id);
    const day = p && dayDefs(config).find((d) => d.dateKey === p.dateKey);
    if (!p || !day) {
      bad.push({ id: pk.id, reason: "isn't one of Kristen's times" });
      continue;
    }
    if (!LESSON_LENGTHS.includes(pk.minutes)) {
      bad.push({ id: pk.id, reason: "has an unsupported length" });
      continue;
    }
    const s0 = toMinutes(p.start);
    const e0 = s0 + pk.minutes;
    if (s0 % 5 !== 0 || !day.windows.some(([a, b]) => s0 >= toMinutes(a) && e0 <= toMinutes(b))) {
      bad.push({ id: pk.id, reason: "is outside Kristen's available times" });
      continue;
    }
    const overlaps = (o: Pick, gapAfter = true) => {
      const q = parseLessonId(o.id);
      if (!q || q.dateKey !== p.dateKey) return false;
      const os = toMinutes(q.start);
      const g = gapAfter ? GAP_MINUTES : 0;
      return s0 < os + o.minutes + g && os < e0 + g;
    };
    const hitsOwn = picks.some((x) => x.id !== pk.id && overlaps(x));
    const hitsOther =
      avail.others.some((o) => overlaps(o)) ||
      avail.breaks.some((b) => b.dateKey === p.dateKey && s0 < toMinutes(b.start) + b.minutes && toMinutes(b.start) < e0);
    if (hitsOwn || hitsOther) {
      // Would the standard length have fitted?
      const e45 = s0 + LESSON_MINUTES;
      const fits45 =
        pk.minutes > LESSON_MINUTES &&
        ![...avail.others, ...picks.filter((x) => x.id !== pk.id)].some((o) => {
          const q = parseLessonId(o.id);
          if (!q || q.dateKey !== p.dateKey) return false;
          const os = toMinutes(q.start);
          return s0 < os + o.minutes + GAP_MINUTES && os < e45 + GAP_MINUTES;
        }) &&
        !avail.breaks.some((b) => b.dateKey === p.dateKey && s0 < toMinutes(b.start) + b.minutes && toMinutes(b.start) < e45);
      bad.push({
        id: pk.id,
        reason: fits45
          ? "only has room for 45 minutes"
          : hitsOwn && !hitsOther
            ? "overlaps another of your picks"
            : "is no longer free",
      });
      continue;
    }
    if (config.maxConsecutive > 0 && !released.has(pk.id)) {
      const without = new Set(bookedSet);
      without.delete(pk.id);
      if (runLengthIfBooked(pk.id, without, lessons) > config.maxConsecutive) {
        bad.push({ id: pk.id, reason: `would be more than ${config.maxConsecutive} lessons in a row for Kristen` });
      }
    }
  }
  return bad;
}

// ── Consecutive-lesson rule ───────────────────────────────────────────────

type LessonLike = { id: string; dateKey: string; startMinutes: number; minutes?: number };

/** Length of the unbroken run that would contain `id` if `id` were booked too. */
export function runLengthIfBooked(id: string, booked: Set<string>, lessons: LessonLike[]): number {
  const target = lessons.find((l) => l.id === id);
  if (!target) return 0;
  const day = lessons.filter((l) => l.dateKey === target.dateKey).sort((a, b) => a.startMinutes - b.startMinutes);
  const i = day.findIndex((l) => l.id === id);
  const adjacent = (a: LessonLike, b: LessonLike) =>
    b.startMinutes === a.startMinutes + (a.minutes ?? LESSON_MINUTES) + GAP_MINUTES;
  let count = 1;
  for (let j = i - 1; j >= 0 && adjacent(day[j], day[j + 1]) && booked.has(day[j].id); j--) count++;
  for (let j = i + 1; j < day.length && adjacent(day[j - 1], day[j]) && booked.has(day[j].id); j++) count++;
  return count;
}

export type LessonState = "booked" | "available" | "auto-break";

export function lessonState(
  id: string,
  lessons: LessonLike[],
  booked: Set<string>,
  released: Set<string>,
  maxConsecutive: number
): LessonState {
  if (booked.has(id)) return "booked";
  if (released.has(id) || maxConsecutive <= 0) return "available";
  return runLengthIfBooked(id, booked, lessons) > maxConsecutive ? "auto-break" : "available";
}


// ── Labels & formatting ───────────────────────────────────────────────────

export function slotLabel(id: string, minutes: number = LESSON_MINUTES): string {
  const p = parseLessonId(id);
  if (!p) return id;
  return `${dayLabels(p.dateKey).shortLabel}, ${p.start}–${toHHMM(toMinutes(p.start) + minutes)}`;
}

/** Price in USD for lessons of the given lengths (the rate is per LESSON_MINUTES). */
export function priceUsd(minutes: number[], rate: RateInfo): number {
  return minutes.reduce((sum, m) => sum + Math.round((rate.usd * m) / LESSON_MINUTES), 0);
}

export function priceZar(minutes: number[], rate: RateInfo): number {
  return Math.round((priceUsd(minutes, rate) * rate.zarPerUsd) / 10) * 10;
}

export function formatMinutes(total: number): string {
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h}h` : `${h}h${String(m).padStart(2, "0")}`;
}

export function sortSlotIds(ids: string[]): string[] {
  return [...ids].sort();
}


export function normalizeCode(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, "");
  const body = cleaned.startsWith("KW") && cleaned.length === 8 ? cleaned.slice(2) : cleaned;
  return body.length === 6 ? `KW-${body}` : "";
}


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

export type ActorRole = "kristen" | "admin";
