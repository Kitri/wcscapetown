'use client';

import { Fragment } from 'react';
import {
  MAX_SLOTS_PER_BOOKING,
  Pick,
  PlanLesson,
  PrivatesConfig,
  PublicAvailability,
  dayDefs,
  lessonState,
  roomFor,
  tentativePlan,
  toHHMM,
} from '@/lib/kristenPrivates/shared';

export const ACCENT = '#1C8AD1';
export const accentTint = (alpha: number) => `rgba(28,138,209,${alpha})`;

type TileState = 'selected' | 'available' | 'break' | 'full';
type Tile = { lesson: PlanLesson; state: TileState; minutes: number };

export function picksFrom(selected: Map<string, number>): Pick[] {
  return [...selected].map(([id, minutes]) => ({ id, minutes }));
}

/**
 * Lays out each day with the person's picks in place (open times shift around a
 * 60-min pick) and returns only what they can book, plus their picks. A slot shows
 * as Kristen's break only when their own picks make it one.
 */
export function visibleTiles(config: PrivatesConfig, avail: PublicAvailability, selected: Map<string, number>): Tile[] {
  const released = new Set(avail.released);
  const others = new Set(avail.others.map((o) => o.id));
  const lessonsOf = (picks: Pick[]) =>
    tentativePlan(config, avail, picks).filter((i): i is PlanLesson => i.kind === 'lesson');

  const base = lessonsOf([]);
  const baseOpen = new Set(
    base.filter((l) => !l.booked && lessonState(l.id, base, others, released, config.maxConsecutive) === 'available').map((l) => l.id)
  );

  const lessons = lessonsOf(picksFrom(selected));
  const withPicks = new Set([...others, ...selected.keys()]);
  const tiles: Tile[] = [];
  for (const l of lessons) {
    if (selected.has(l.id)) {
      tiles.push({ lesson: l, state: 'selected', minutes: selected.get(l.id)! });
      continue;
    }
    if (l.booked) continue;
    const st = lessonState(l.id, lessons, withPicks, released, config.maxConsecutive);
    if (st === 'available') {
      tiles.push({ lesson: l, state: selected.size >= MAX_SLOTS_PER_BOOKING ? 'full' : 'available', minutes: l.minutes });
    } else if (baseOpen.has(l.id)) {
      tiles.push({ lesson: l, state: 'break', minutes: l.minutes }); // their own picks made this a break
    }
  }
  return tiles;
}

/** Can the pick at `id` be 60 minutes without running into anything? */
export function canBeLong(config: PrivatesConfig, avail: PublicAvailability, selected: Map<string, number>, id: string): boolean {
  const items = tentativePlan(config, avail, picksFrom(selected));
  const l = items.find((i): i is PlanLesson => i.kind === 'lesson' && i.id === id);
  return !!l && roomFor(config, items, l.dateKey, l.startMinutes) >= 60;
}

const hatch = 'repeating-linear-gradient(135deg, rgba(255,209,23,0.18) 0 6px, rgba(255,209,23,0.05) 6px 12px)';

export default function SlotPicker({
  avail,
  selected,
  onToggle,
  config,
}: {
  avail: PublicAvailability;
  selected: Map<string, number>;
  onToggle: (id: string) => void;
  config: PrivatesConfig;
}) {
  const tiles = visibleTiles(config, avail, selected);
  const anyBreakFromPicks = tiles.some((t) => t.state === 'break');

  return (
    <div>
      <div className={`grid gap-4 ${config.days.length >= 4 ? 'md:grid-cols-4' : config.days.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
        {dayDefs(config).map((day) => {
          const dayTiles = tiles.filter((t) => t.lesson.dateKey === day.dateKey);
          const open = dayTiles.filter((t) => t.state !== 'break').length;
          return (
            <div key={day.dateKey} className="bg-white rounded-2xl p-4 shadow-sm">
              <div className="mb-3">
                <p className="text-[11px] uppercase tracking-widest font-semibold" style={{ color: ACCENT }}>
                  {day.weekday}
                </p>
                <p className="font-spartan font-semibold text-lg leading-tight">{day.label.replace(`${day.weekday} `, '')}</p>
                {day.venueHint && <p className="text-xs text-text-dark/55 mt-0.5">📍 {day.venueHint}</p>}
              </div>

              {dayTiles.length === 0 ? (
                <p className="text-sm text-text-dark/45 rounded-xl bg-cloud-dancer py-4 text-center">Fully booked</p>
              ) : (
                <>
                  <p className="text-xs text-text-dark/45 -mt-2 mb-2">
                    {open} time{open === 1 ? '' : 's'} available
                  </p>
                  <div className="grid grid-cols-3 md:grid-cols-1 gap-2">
                    {dayTiles.map((t, i) => {
                      const prev = dayTiles[i - 1];
                      const newWindow = prev && prev.lesson.windowIndex !== t.lesson.windowIndex;
                      return (
                        <Fragment key={t.lesson.id}>
                          {newWindow && day.note && (
                            <div
                              className="col-span-3 md:col-span-1 text-center text-[11px] font-semibold rounded-lg py-2 px-2"
                              style={{ backgroundColor: accentTint(0.08), color: ACCENT }}
                            >
                              {day.note}
                            </div>
                          )}
                          <TileButton tile={t} onToggle={onToggle} />
                        </Fragment>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          );
        })}
      </div>

      <p className="text-xs text-text-dark/55 mt-4">
        Lessons are 45 minutes; you can make any of your picks 60 minutes below. You can book up to {MAX_SLOTS_PER_BOOKING}.
        {anyBreakFromPicks &&
          ` Kristen takes a break after ${config.maxConsecutive} lessons in a row, so the striped slots can't be added to your picks.`}
      </p>
    </div>
  );
}

function TileButton({ tile, onToggle }: { tile: Tile; onToggle: (id: string) => void }) {
  const { lesson, state, minutes } = tile;
  const clickable = state === 'available' || state === 'selected';
  const end = toHHMM(lesson.startMinutes + minutes);

  let style: React.CSSProperties = {};
  let sub = '';
  if (state === 'selected') {
    style = { backgroundColor: ACCENT, borderColor: ACCENT, color: 'white' };
    sub = `${minutes} min ✓`;
  } else if (state === 'available') {
    style = { backgroundColor: 'white', borderColor: 'rgba(40,39,35,0.15)' };
    sub = 'Tap to book';
  } else if (state === 'full') {
    style = { backgroundColor: 'white', borderColor: 'rgba(40,39,35,0.08)', color: 'rgba(40,39,35,0.35)' };
    sub = 'Limit reached';
  } else {
    style = { background: hatch, borderColor: 'rgba(200,160,0,0.45)', borderStyle: 'dashed', color: 'rgba(120,95,0,0.8)' };
    sub = 'Kristen’s break';
  }

  return (
    <button
      type="button"
      disabled={!clickable}
      onClick={() => onToggle(lesson.id)}
      aria-pressed={state === 'selected'}
      aria-label={`${lesson.start} to ${end}: ${sub}`}
      className={`rounded-xl border-2 px-2 py-2.5 text-left transition-all ${
        clickable ? 'hover:-translate-y-0.5 hover:shadow-md cursor-pointer' : 'cursor-not-allowed'
      } ${state === 'available' ? 'hover:!border-[#1C8AD1]' : ''}`}
      style={style}
    >
      <span className="block font-spartan font-semibold text-base leading-none">{lesson.start}</span>
      <span className="block text-[11px] opacity-70 mt-1">to {end}</span>
      <span className="block text-[10px] font-semibold uppercase tracking-wide mt-1.5 opacity-90">{sub}</span>
    </button>
  );
}

/** 45 | 60 switch for one pick. */
export function LengthToggle({
  minutes,
  canLong,
  onChange,
}: {
  minutes: number;
  canLong: boolean;
  onChange: (m: number) => void;
}) {
  return (
    <span className="inline-flex rounded-lg border border-text-dark/15 overflow-hidden text-xs font-semibold" role="group" aria-label="Lesson length">
      {[45, 60].map((m) => {
        const active = minutes === m;
        const disabled = m === 60 && !canLong && !active;
        return (
          <button
            key={m}
            type="button"
            disabled={disabled}
            onClick={() => onChange(m)}
            aria-pressed={active}
            title={disabled ? 'Not enough time before the next lesson' : undefined}
            className="px-2.5 py-1 disabled:opacity-35"
            style={active ? { backgroundColor: ACCENT, color: 'white' } : { backgroundColor: 'white' }}
          >
            {m} min
          </button>
        );
      })}
    </span>
  );
}
