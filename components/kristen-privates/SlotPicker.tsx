'use client';

import { Fragment } from 'react';
import {
  MAX_SLOTS_PER_BOOKING,
  PrivatesConfig,
  PublicSlot,
  dayDefs,
  lessonState,
} from '@/lib/kristenPrivates/shared';

export const ACCENT = '#1C8AD1';
export const accentTint = (alpha: number) => `rgba(28,138,209,${alpha})`;

type TileState = 'selected' | 'available' | 'break' | 'full';

/**
 * Only slots someone could book are shown. A shown slot turns into a "break"
 * tile when the person's own picks would make it the 5th lesson in a row.
 */
export function visibleTiles(slots: PublicSlot[], selected: Set<string>, maxConsecutive: number): Map<string, TileState> {
  const taken = new Set<string>();
  const released = new Set<string>();
  for (const s of slots) {
    if (s.takenByOther) taken.add(s.id);
    if (s.released) released.add(s.id);
  }
  const withPicks = new Set([...taken, ...selected]);
  const out = new Map<string, TileState>();
  for (const s of slots) {
    if (selected.has(s.id)) {
      out.set(s.id, 'selected');
      continue;
    }
    if (s.takenByOther) continue;
    if (!s.mine && lessonState(s.id, slots, taken, released, maxConsecutive) !== 'available') continue; // Kristen's break
    if (lessonState(s.id, slots, withPicks, released, maxConsecutive) !== 'available') out.set(s.id, 'break');
    else out.set(s.id, selected.size >= MAX_SLOTS_PER_BOOKING ? 'full' : 'available');
  }
  return out;
}

const hatch = 'repeating-linear-gradient(135deg, rgba(255,209,23,0.18) 0 6px, rgba(255,209,23,0.05) 6px 12px)';

export default function SlotPicker({
  slots,
  selected,
  onToggle,
  config,
}: {
  slots: PublicSlot[];
  selected: Set<string>;
  onToggle: (id: string) => void;
  config: PrivatesConfig;
}) {
  const tiles = visibleTiles(slots, selected, config.maxConsecutive);
  const anyBreakFromPicks = [...tiles.values()].includes('break');

  return (
    <div>
      <div className={`grid gap-4 ${config.days.length >= 4 ? 'md:grid-cols-4' : config.days.length === 3 ? 'md:grid-cols-3' : 'md:grid-cols-2'}`}>
        {dayDefs(config).map((day) => {
          const daySlots = slots.filter((s) => s.dateKey === day.dateKey && tiles.has(s.id));
          const open = daySlots.filter((s) => tiles.get(s.id) !== 'break').length;
          return (
            <div key={day.dateKey} className="bg-white rounded-2xl p-4 shadow-sm">
              <div className="mb-3">
                <p className="text-[11px] uppercase tracking-widest font-semibold" style={{ color: ACCENT }}>
                  {day.weekday}
                </p>
                <p className="font-spartan font-semibold text-lg leading-tight">{day.label.replace(`${day.weekday} `, '')}</p>
                {day.venueHint && <p className="text-xs text-text-dark/55 mt-0.5">📍 {day.venueHint}</p>}
              </div>

              {daySlots.length === 0 ? (
                <p className="text-sm text-text-dark/45 rounded-xl bg-cloud-dancer py-4 text-center">Fully booked</p>
              ) : (
                <>
                  <p className="text-xs text-text-dark/45 -mt-2 mb-2">
                    {open} time{open === 1 ? '' : 's'} available
                  </p>
                  <div className="grid grid-cols-3 md:grid-cols-1 gap-2">
                    {daySlots.map((slot, i) => {
                      const prev = daySlots[i - 1];
                      const newWindow = prev && prev.windowIndex !== slot.windowIndex;
                      return (
                        <Fragment key={slot.id}>
                          {newWindow && day.note && (
                            <div
                              className="col-span-3 md:col-span-1 text-center text-[11px] font-semibold rounded-lg py-2 px-2"
                              style={{ backgroundColor: accentTint(0.08), color: ACCENT }}
                            >
                              {day.note}
                            </div>
                          )}
                          <Tile slot={slot} state={tiles.get(slot.id)!} onToggle={onToggle} />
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
        Lessons are 45 minutes. You can book up to {MAX_SLOTS_PER_BOOKING}.
        {anyBreakFromPicks &&
          ` Kristen takes a break after ${config.maxConsecutive} lessons in a row, so the striped slots can't be added to your picks.`}
      </p>
    </div>
  );
}

function Tile({ slot, state, onToggle }: { slot: PublicSlot; state: TileState; onToggle: (id: string) => void }) {
  const clickable = state === 'available' || state === 'selected';

  let style: React.CSSProperties = {};
  let sub = '';
  if (state === 'selected') {
    style = { backgroundColor: ACCENT, borderColor: ACCENT, color: 'white' };
    sub = 'Selected ✓';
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
      onClick={() => onToggle(slot.id)}
      aria-pressed={state === 'selected'}
      aria-label={`${slot.start} to ${slot.end}: ${sub}`}
      className={`rounded-xl border-2 px-2 py-2.5 text-left transition-all ${
        clickable ? 'hover:-translate-y-0.5 hover:shadow-md cursor-pointer' : 'cursor-not-allowed'
      } ${state === 'available' ? 'hover:!border-[#1C8AD1]' : ''}`}
      style={style}
    >
      <span className="block font-spartan font-semibold text-base leading-none">{slot.start}</span>
      <span className="block text-[11px] opacity-70 mt-1">to {slot.end}</span>
      <span className="block text-[10px] font-semibold uppercase tracking-wide mt-1.5 opacity-90">{sub}</span>
    </button>
  );
}
