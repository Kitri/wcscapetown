'use client';

import { useCallback, useEffect, useState } from 'react';
import { ACCENT, accentTint } from '@/components/kristen-privates/SlotPicker';
import { ErrorBox, Spinner } from '@/components/kristen-privates/common';
import { DAYS, MAX_CONSECUTIVE, RateInfo, SlotState, formatRand, zarFor } from '@/lib/kristenPrivates/shared';

type Slot = {
  id: string;
  dateKey: string;
  start: string;
  end: string;
  state: SlotState;
  released: boolean;
  booking: null | {
    rowNumber: number;
    code: string;
    firstName: string;
    surname: string;
    phone: string;
    email: string;
    location: string;
    createdAt: string;
  };
};
type Schedule = { slots: Slot[]; venues: Record<string, string>; rate: RateInfo };

function waLink(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `27${digits.slice(1)}`; // SA local number
  return `https://wa.me/${digits}`;
}

export default function ScheduleClient({ initialAuthed }: { initialAuthed: boolean }) {
  const [authed, setAuthed] = useState(initialAuthed);
  const [passcode, setPasscode] = useState('');
  const [data, setData] = useState<Schedule | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/kristen-privates/schedule', { cache: 'no-store' });
      if (res.status === 401) {
        setAuthed(false);
        return;
      }
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setData(json);
      setError('');
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Couldn’t load the schedule.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (authed) load();
  }, [authed, load]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await fetch('/api/kristen-privates/schedule/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    if (res.ok) setAuthed(true);
    else setError('That passcode isn’t right.');
  };

  const act = async (key: string, body: Record<string, string>) => {
    setBusy(key);
    setError('');
    try {
      const res = await fetch('/api/kristen-privates/schedule/action', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setData(json);
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Couldn’t save that.');
    } finally {
      setBusy(null);
    }
  };

  if (!authed) {
    return (
      <main className="min-h-screen bg-text-dark flex items-center justify-center p-4">
        <form onSubmit={login} className="bg-white rounded-2xl p-7 w-full max-w-sm shadow-xl">
          <p className="text-xs uppercase tracking-widest font-semibold mb-1" style={{ color: ACCENT }}>WCS Cape Town</p>
          <h1 className="font-spartan font-bold text-2xl mb-5">Kristen&apos;s private lessons</h1>
          <label className="block text-sm font-semibold mb-1">Passcode</label>
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            className="w-full border-2 border-text-dark/15 rounded-lg px-4 py-3 mb-4 focus:outline-none focus:border-[#1C8AD1]"
            autoFocus
          />
          {error && <ErrorBox>{error}</ErrorBox>}
          <button className="w-full text-white py-3 rounded-lg font-semibold" style={{ backgroundColor: ACCENT }}>
            Open schedule
          </button>
        </form>
      </main>
    );
  }

  const booked = data?.slots.filter((s) => s.booking) ?? [];
  const students = new Set(booked.map((s) => s.booking!.code)).size;

  return (
    <main className="min-h-screen bg-cloud-dancer pb-16">
      <header className="bg-text-dark text-white px-[5%] py-6">
        <div className="max-w-[900px] mx-auto flex items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-white/50">Private lessons · 14–17 Dec</p>
            <h1 className="font-spartan font-bold text-2xl">Kristen&apos;s schedule</h1>
          </div>
          <div className="flex gap-2">
            <button onClick={load} className="text-sm px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20">
              {loading ? <Spinner /> : '↻ Refresh'}
            </button>
            <button
              onClick={async () => {
                await fetch('/api/kristen-privates/schedule/logout', { method: 'POST' });
                setAuthed(false);
                setData(null);
              }}
              className="text-sm px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <div className="max-w-[900px] mx-auto px-[5%] pt-6">
        {error && <ErrorBox>{error}</ErrorBox>}
        {!data && !error && (
          <p className="text-center py-12 text-text-dark/60">
            <Spinner /> Loading…
          </p>
        )}

        {data && (
          <>
            <div className="grid grid-cols-3 gap-3 mb-6">
              <Stat label="Lessons" value={String(booked.length)} />
              <Stat label="Students" value={String(students)} />
              <Stat label="Total" value={`$${booked.length * data.rate.usd}`} sub={`≈ ${formatRand(zarFor(booked.length, data.rate))}`} />
            </div>

            <p className="text-xs text-text-dark/55 mb-6">
              The slot next to {MAX_CONSECUTIVE} lessons in a row becomes a break automatically. Release any break to make it
              bookable again, or tap “Make break” on an open slot.
            </p>

            <div className="space-y-6">
              {DAYS.map((day) => {
                const slots = data.slots.filter((s) => s.dateKey === day.dateKey);
                const dayBooked = slots.filter((s) => s.booking).length;
                return (
                  <section key={day.dateKey} className="bg-white rounded-2xl shadow-sm overflow-hidden">
                    <div className="px-5 py-3 text-white flex items-baseline justify-between" style={{ backgroundColor: ACCENT }}>
                      <h2 className="font-spartan font-semibold text-lg">{day.label}</h2>
                      <span className="text-sm text-white/80">
                        {dayBooked}/{slots.length} booked
                      </span>
                    </div>

                    <VenueEditor
                      key={`${day.dateKey}-${data.venues[day.dateKey] ?? ''}`}
                      hint={day.venueHint}
                      value={data.venues[day.dateKey] ?? ''}
                      busy={busy === `venue-${day.dateKey}`}
                      onSave={(location) => act(`venue-${day.dateKey}`, { action: 'set-venue', dateKey: day.dateKey, location })}
                    />

                    <ul className="divide-y divide-text-dark/5">
                      {slots.map((s, i) => {
                        const prev = slots[i - 1];
                        const gap = prev && toMin(s.start) - toMin(prev.end) > 5;
                        return (
                          <li key={s.id}>
                            {gap && day.note && (
                              <div className="px-5 py-2 text-xs font-semibold text-center" style={{ backgroundColor: accentTint(0.08), color: ACCENT }}>
                                {day.note}
                              </div>
                            )}
                            <SlotRow slot={s} busy={busy} act={act} />
                          </li>
                        );
                      })}
                    </ul>
                  </section>
                );
              })}
            </div>
          </>
        )}
      </div>
    </main>
  );
}

function toMin(hhmm: string) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

function Stat({ label, value, sub }: { label: string; value: string; sub?: string }) {
  return (
    <div className="bg-white rounded-xl p-4 shadow-sm">
      <p className="text-[10px] uppercase tracking-widest text-text-dark/45">{label}</p>
      <p className="font-spartan font-bold text-2xl">{value}</p>
      {sub && <p className="text-xs text-text-dark/50">{sub}</p>}
    </div>
  );
}

function VenueEditor({ hint, value, busy, onSave }: { hint: string; value: string; busy: boolean; onSave: (v: string) => void }) {
  const [v, setV] = useState(value);
  const dirty = v.trim() !== value;
  return (
    <div className="px-5 py-3 bg-cloud-dancer/60 border-b border-text-dark/5">
      <label className="block text-[11px] uppercase tracking-widest text-text-dark/50 mb-1">
        Address students see for this day
      </label>
      <div className="flex gap-2">
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder={`${hint} (address not shared yet)`}
          className="flex-1 min-w-0 border border-text-dark/15 rounded-lg px-3 py-2 text-sm focus:outline-none focus:border-[#1C8AD1]"
        />
        {dirty && (
          <button onClick={() => onSave(v.trim())} disabled={busy} className="text-white text-sm px-3 rounded-lg font-semibold disabled:opacity-60" style={{ backgroundColor: ACCENT }}>
            {busy ? <Spinner /> : 'Save'}
          </button>
        )}
      </div>
    </div>
  );
}

function SlotRow({
  slot,
  busy,
  act,
}: {
  slot: Slot;
  busy: string | null;
  act: (key: string, body: Record<string, string>) => void;
}) {
  const [confirm, setConfirm] = useState(false);
  const [editLoc, setEditLoc] = useState(false);
  const [loc, setLoc] = useState(slot.booking?.location ?? '');
  const isBusy = busy === slot.id;
  const btn = 'text-xs font-semibold px-3 py-1.5 rounded-lg border disabled:opacity-50';

  const time = (
    <div className="w-[74px] shrink-0">
      <p className="font-spartan font-semibold text-base leading-none">{slot.start}</p>
      <p className="text-[11px] text-text-dark/45 mt-1">to {slot.end}</p>
    </div>
  );

  if (slot.booking) {
    const b = slot.booking;
    return (
      <div className="px-5 py-3.5 flex gap-3" style={{ backgroundColor: accentTint(0.05) }}>
        {time}
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2">
            <p className="font-semibold">{b.firstName} {b.surname}</p>
            <span className="font-mono text-[11px] text-text-dark/45">{b.code}</span>
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm mt-0.5">
            <a href={`tel:${b.phone.replace(/[^\d+]/g, '')}`} className="hover:underline" style={{ color: ACCENT }}>📱 {b.phone}</a>
            <a href={waLink(b.phone)} target="_blank" rel="noopener noreferrer" className="hover:underline text-green-700">WhatsApp</a>
            {b.email && <a href={`mailto:${b.email}`} className="hover:underline text-text-dark/60 truncate">{b.email}</a>}
          </div>
          {b.location && !editLoc && <p className="text-xs text-text-dark/60 mt-1">📍 {b.location}</p>}
          {editLoc && (
            <div className="flex gap-2 mt-2">
              <input
                value={loc}
                onChange={(e) => setLoc(e.target.value)}
                placeholder="Address just for this lesson (blank = day's address)"
                className="flex-1 min-w-0 border border-text-dark/15 rounded-lg px-3 py-1.5 text-sm"
              />
              <button
                className={btn}
                style={{ borderColor: ACCENT, color: ACCENT }}
                disabled={isBusy}
                onClick={() => {
                  act(slot.id, { action: 'set-lesson-location', slotId: slot.id, location: loc.trim() });
                  setEditLoc(false);
                }}
              >
                Save
              </button>
            </div>
          )}
          <div className="flex flex-wrap gap-2 mt-2">
            {!editLoc && (
              <button className={`${btn} border-text-dark/15 text-text-dark/70`} onClick={() => setEditLoc(true)}>
                {b.location ? 'Change address' : 'Custom address'}
              </button>
            )}
            {!confirm ? (
              <button className={`${btn} border-red-200 text-red-600`} onClick={() => setConfirm(true)}>
                Cancel lesson
              </button>
            ) : (
              <>
                <button className={`${btn} bg-red-600 border-red-600 text-white`} disabled={isBusy} onClick={() => act(slot.id, { action: 'cancel-lesson', slotId: slot.id })}>
                  {isBusy ? <Spinner /> : 'Yes, cancel it'}
                </button>
                <button className={`${btn} border-text-dark/15`} onClick={() => setConfirm(false)}>Keep</button>
              </>
            )}
          </div>
        </div>
      </div>
    );
  }

  const isBreak = slot.state === 'break' || slot.state === 'auto-break';
  const label =
    slot.state === 'break'
      ? 'Break (you set this)'
      : slot.state === 'auto-break'
        ? `Auto break (after ${MAX_CONSECUTIVE} in a row)`
        : slot.released
          ? 'Open (auto break released)'
          : 'Open';

  return (
    <div
      className="px-5 py-3 flex items-center gap-3"
      style={isBreak ? { background: 'repeating-linear-gradient(135deg, rgba(255,209,23,0.14) 0 6px, transparent 6px 12px)' } : undefined}
    >
      {time}
      <p className={`flex-1 text-sm ${isBreak ? 'text-yellow-800 font-semibold' : 'text-text-dark/50'}`}>
        {isBreak ? '☕ ' : ''}
        {label}
      </p>
      {isBreak ? (
        <button className={`${btn} bg-white`} style={{ borderColor: ACCENT, color: ACCENT }} disabled={isBusy} onClick={() => act(slot.id, { action: 'release', slotId: slot.id })}>
          {isBusy ? <Spinner /> : 'Release'}
        </button>
      ) : slot.released ? (
        <button className={`${btn} border-yellow-300 text-yellow-800 bg-white`} disabled={isBusy} onClick={() => act(slot.id, { action: 'unrelease', slotId: slot.id })}>
          {isBusy ? <Spinner /> : 'Put break back'}
        </button>
      ) : (
        <button className={`${btn} border-yellow-300 text-yellow-800 bg-white`} disabled={isBusy} onClick={() => act(slot.id, { action: 'mark-break', slotId: slot.id })}>
          {isBusy ? <Spinner /> : 'Make break'}
        </button>
      )}
    </div>
  );
}
