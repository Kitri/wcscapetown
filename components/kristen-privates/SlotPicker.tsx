'use client';

import {
  DAYS,
  MAX_CONSECUTIVE,
  MAX_SLOTS_PER_BOOKING,
  PublicSlot,
  SLOT_BY_ID,
  slotState,
  slotsForDay,
} from '@/lib/kristenPrivates/shared';

export const ACCENT = '#1C8AD1';
export const accentTint = (alpha: number) => `rgba(28,138,209,${alpha})`;

type TileState = 'selected' | 'available' | 'booked' | 'break' | 'full';

export function tileStates(slots: PublicSlot[], selected: Set<string>): Record<string, TileState> {
  const booked = new Set<string>(selected);
  const manualBreaks = new Set<string>();
  const released = new Set<string>();
  for (const s of slots) {
    if (s.takenByOther) booked.add(s.id);
    if (s.manualBreak) manualBreaks.add(s.id);
    if (s.released) released.add(s.id);
  }
  const out: Record<string, TileState> = {};
  for (const s of slots) {
    if (selected.has(s.id)) out[s.id] = 'selected';
    else if (s.takenByOther) out[s.id] = 'booked';
    else {
      const st = slotState(s.id, { booked, manualBreaks, released });
      out[s.id] = st === 'available' ? (selected.size >= MAX_SLOTS_PER_BOOKING ? 'full' : 'available') : 'break';
    }
  }
  return out;
}

const hatch = 'repeating-linear-gradient(135deg, rgba(255,209,23,0.18) 0 6px, rgba(255,209,23,0.05) 6px 12px)';

export default function SlotPicker({
  slots,
  selected,
  onToggle,
}: {
  slots: PublicSlot[];
  selected: Set<string>;
  onToggle: (id: string) => void;
}) {
  const states = tileStates(slots, selected);
  const known = new Set(slots.map((s) => s.id));

  return (
    <div>
      <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-text-dark/70 mb-5">
        <Legend swatch={{ border: '2px solid rgba(40,39,35,0.15)', background: 'white' }} label="Available" />
        <Legend swatch={{ background: ACCENT }} label="Your pick" />
        <Legend swatch={{ background: 'rgba(40,39,35,0.08)' }} label="Booked" />
        <Legend swatch={{ background: hatch, border: '1px dashed rgba(200,160,0,0.6)' }} label="Kristen's break" />
      </div>

      <div className="grid md:grid-cols-4 gap-4">
        {DAYS.map((day) => {
          const daySlots = slotsForDay(day.dateKey).filter((s) => known.has(s.id));
          const open = daySlots.filter((s) => states[s.id] === 'available' || states[s.id] === 'selected').length;
          return (
            <div key={day.dateKey} className="bg-white rounded-2xl p-4 shadow-sm">
              <div className="mb-3">
                <p className="text-[11px] uppercase tracking-widest font-semibold" style={{ color: ACCENT }}>
                  {day.weekday}
                </p>
                <p className="font-spartan font-semibold text-lg leading-tight">{day.label.replace(`${day.weekday} `, '')}</p>
                <p className="text-xs text-text-dark/55 mt-0.5">📍 {day.venueHint}</p>
                <p className="text-xs text-text-dark/45 mt-0.5">{open} open slot{open === 1 ? '' : 's'}</p>
              </div>

              <div className="grid grid-cols-3 md:grid-cols-1 gap-2">
                {daySlots.map((slot, i) => {
                  const prev = daySlots[i - 1];
                  const newWindow = prev && prev.windowIndex !== slot.windowIndex;
                  return (
                    <SlotFragment key={slot.id}>
                      {newWindow && day.note && (
                        <div
                          className="col-span-3 md:col-span-1 text-center text-[11px] font-semibold rounded-lg py-2 px-2"
                          style={{ backgroundColor: accentTint(0.08), color: ACCENT }}
                        >
                          {day.note}
                        </div>
                      )}
                      <Tile id={slot.id} state={states[slot.id]} onToggle={onToggle} />
                    </SlotFragment>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <p className="text-xs text-text-dark/55 mt-4">
        Lessons are 45 minutes with a 5-minute changeover. After {MAX_CONSECUTIVE} lessons in a row Kristen gets a
        break, so the slot next to a run of {MAX_CONSECUTIVE} can&apos;t be booked. You can book up to{' '}
        {MAX_SLOTS_PER_BOOKING} lessons.
      </p>
    </div>
  );
}

function SlotFragment({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}

function Legend({ swatch, label }: { swatch: React.CSSProperties; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="inline-block w-4 h-4 rounded" style={swatch} />
      {label}
    </span>
  );
}

function Tile({ id, state, onToggle }: { id: string; state: TileState; onToggle: (id: string) => void }) {
  const slot = SLOT_BY_ID.get(id)!;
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
  } else if (state === 'booked') {
    style = { backgroundColor: 'rgba(40,39,35,0.06)', borderColor: 'transparent', color: 'rgba(40,39,35,0.35)' };
    sub = 'Booked';
  } else {
    style = { background: hatch, borderColor: 'rgba(200,160,0,0.45)', borderStyle: 'dashed', color: 'rgba(120,95,0,0.8)' };
    sub = 'Break';
  }

  return (
    <button
      type="button"
      disabled={!clickable}
      onClick={() => onToggle(id)}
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
