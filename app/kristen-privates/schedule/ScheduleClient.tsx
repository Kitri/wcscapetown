'use client';

import { useCallback, useEffect, useState } from 'react';
import { ACCENT, accentTint } from '@/components/kristen-privates/SlotPicker';
import { ErrorBox, Spinner } from '@/components/kristen-privates/common';
import {
  ActorRole,
  DayDef,
  DayEvent,
  LESSON_MINUTES,
  LessonState,
  MIN_BREAK_MINUTES,
  PrivatesConfig,
  RateInfo,
  dateRangeLabel,
  dayDefs,
  dayLabels,
  formatRand,
  priceUsd,
  priceZar,
} from '@/lib/kristenPrivates/shared';
import SettingsPanel from './SettingsPanel';

type LessonItem = {
  kind: 'lesson';
  id: string;
  dateKey: string;
  start: string;
  end: string;
  startMinutes: number;
  minutes: number;
  windowIndex: number;
  state: LessonState;
  released: boolean;
  maxBreakMinutes: number;
  booking: null | {
    code: string;
    firstName: string;
    surname: string;
    phone: string;
    email: string;
    people: number;
    location: string;
    notes: string;
  };
};
type BreakItem = {
  kind: 'break';
  key: string;
  dateKey: string;
  start: string;
  end: string;
  startMinutes: number;
  minutes: number;
  windowIndex: number;
  maxMinutes: number;
  auto?: boolean;
};
type GapItem = {
  kind: 'gap';
  dateKey: string;
  start: string;
  end: string;
  startMinutes: number;
  minutes: number;
  windowIndex: number;
};
type Item = LessonItem | BreakItem | GapItem;
type Schedule = { role: ActorRole; items: Item[]; venues: Record<string, string>; rate: RateInfo; config: PrivatesConfig };
type Act = (key: string, body: Record<string, string | number>) => Promise<boolean>;

function waLink(phone: string): string {
  let digits = phone.replace(/\D/g, '');
  if (digits.startsWith('0')) digits = `27${digits.slice(1)}`; // SA local number
  return `https://wa.me/${digits}`;
}

function lengthOptions(max: number, current?: number): number[] {
  const opts: number[] = [];
  for (let m = MIN_BREAK_MINUTES; m <= Math.min(max, 180); m += 5) opts.push(m);
  if (current && !opts.includes(current)) opts.push(current);
  return opts.sort((a, b) => a - b);
}

const btn = 'text-xs font-semibold px-3 py-1.5 rounded-lg border disabled:opacity-50 bg-white';
const select = 'text-xs font-semibold px-2 py-1.5 rounded-lg border border-yellow-300 text-yellow-900 bg-white';

export default function ScheduleClient({ initialRole }: { initialRole: ActorRole | null }) {
  const [role, setRole] = useState<ActorRole | null>(initialRole);
  const [passcode, setPasscode] = useState('');
  const [showPasscode, setShowPasscode] = useState(false);
  const [data, setData] = useState<Schedule | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'schedule' | 'settings'>('schedule');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch('/api/kristen-privates/schedule', { cache: 'no-store' });
      if (res.status === 401) {
        setRole(null);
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
    if (role) load();
  }, [role, load]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const res = await fetch('/api/kristen-privates/schedule/auth', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    const json = await res.json().catch(() => ({}));
    if (res.ok) setRole(json.role);
    else setError('That passcode isn’t right.');
  };

  const act: Act = async (key, body) => {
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
      return true;
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Couldn’t save that.');
      return false;
    } finally {
      setBusy(null);
    }
  };

  if (!role) {
    return (
      <main className="min-h-screen bg-text-dark flex items-center justify-center p-4">
        <form onSubmit={login} className="bg-white rounded-2xl p-7 w-full max-w-sm shadow-xl">
          <p className="text-xs uppercase tracking-widest font-semibold mb-1" style={{ color: ACCENT }}>WCS Cape Town</p>
          <h1 className="font-spartan font-bold text-2xl mb-5">Kristen&apos;s private lessons</h1>
          <label className="block text-sm font-semibold mb-1">Passcode</label>
          <div className="relative mb-4">
            <input
              type={showPasscode ? 'text' : 'password'}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className="w-full border-2 border-text-dark/15 rounded-lg pl-4 pr-12 py-3 focus:outline-none focus:border-[#1C8AD1]"
              autoFocus
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
            />
            <button
              type="button"
              onClick={() => setShowPasscode((v) => !v)}
              aria-label={showPasscode ? 'Hide passcode' : 'Show passcode'}
              aria-pressed={showPasscode}
              className="absolute inset-y-0 right-0 px-3 flex items-center text-text-dark/50 hover:text-text-dark"
            >
              {showPasscode ? (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94" />
                  <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19" />
                  <path d="M14.12 14.12a3 3 0 1 1-4.24-4.24" />
                  <line x1="1" y1="1" x2="23" y2="23" />
                </svg>
              ) : (
                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z" />
                  <circle cx="12" cy="12" r="3" />
                </svg>
              )}
            </button>
          </div>
          {error && <ErrorBox>{error}</ErrorBox>}
          <button className="w-full text-white py-3 rounded-lg font-semibold" style={{ backgroundColor: ACCENT }}>
            Open schedule
          </button>
        </form>
      </main>
    );
  }

  const lessons = (data?.items.filter((i) => i.kind === 'lesson') ?? []) as LessonItem[];
  const booked = lessons.filter((s) => s.booking);
  const students = new Set(booked.map((s) => s.booking!.code)).size;
  const freeTargets = lessons.filter((l) => !l.booking);

  return (
    <main className="min-h-screen bg-cloud-dancer pb-16">
      <header className="bg-text-dark text-white px-[5%] py-6">
        <div className="max-w-[900px] mx-auto flex items-center justify-between gap-4">
          <div>
            <p className="text-xs uppercase tracking-widest text-white/50">Private lessons{data ? ` · ${dateRangeLabel(data.config)}` : ''}</p>
            <h1 className="font-spartan font-bold text-2xl">Kristen&apos;s schedule</h1>
            <p className="text-xs text-white/60 mt-0.5">Logged in as {role === 'admin' ? 'admin' : 'Kristen'}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={load} className="text-sm px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20">
              {loading ? <Spinner /> : '↻ Refresh'}
            </button>
            <button
              onClick={async () => {
                await fetch('/api/kristen-privates/schedule/logout', { method: 'POST' });
                setRole(null);
                setData(null);
              }}
              className="text-sm px-3 py-2 rounded-lg bg-white/10 hover:bg-white/20"
            >
              Log out
            </button>
          </div>
        </div>
      </header>

      <nav className="bg-text-dark px-[5%]">
        <div className="max-w-[900px] mx-auto flex gap-1">
          {(['schedule', 'settings'] as const).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTab(t);
                setError('');
              }}
              className={`px-4 py-2.5 text-sm font-semibold rounded-t-lg transition-colors ${
                tab === t ? 'bg-cloud-dancer text-text-dark' : 'text-white/60 hover:text-white'
              }`}
            >
              {t === 'schedule' ? '📅 Schedule' : '⚙️ Settings'}
            </button>
          ))}
        </div>
      </nav>

      <div className="max-w-[900px] mx-auto px-[5%] pt-6">
        {error && (
          <div className="sticky top-2 z-30">
            <ErrorBox>{error}</ErrorBox>
          </div>
        )}
        {!data && !error && (
          <p className="text-center py-12 text-text-dark/60">
            <Spinner /> Loading…
          </p>
        )}

        {data && tab === 'settings' && (
          <SettingsPanel
            config={data.config}
            onSaved={(json) => {
              setData(json as Schedule);
            }}
            onError={setError}
          />
        )}

        {data && tab === 'schedule' && (
          <>
            <div className="grid grid-cols-3 gap-3 mb-6">
              <Stat label="Lessons" value={String(booked.length)} />
              <Stat label="Students" value={String(students)} />
              <Stat
                label="Total"
                value={`$${priceUsd(booked.map((b) => b.minutes), data.rate)}`}
                sub={`≈ ${formatRand(priceZar(booked.map((b) => b.minutes), data.rate))}`}
              />
            </div>

            <div className="text-xs text-text-dark/60 mb-6 space-y-1">
              <p>• After {data.config.maxConsecutive} lessons in a row you get an automatic {data.config.autoBreakMinutes}-min break. Change its length, or release it to keep that time bookable.</p>
              <p>• Change a break&apos;s length and the open slots after it move to fit. Booked lessons only move when you move them.</p>
            </div>

            <div className="space-y-6">
              {dayDefs(data.config).map((day) => {
                const items = data.items.filter((s) => s.dateKey === day.dateKey);
                const dayLessons = items.filter((s) => s.kind === 'lesson') as LessonItem[];
                const dayBooked = dayLessons.filter((s) => s.booking).length;
                return (
                  <section key={day.dateKey} className="bg-white rounded-2xl shadow-sm overflow-hidden">
                    <div className="px-5 py-3 text-white flex items-baseline justify-between" style={{ backgroundColor: ACCENT }}>
                      <h2 className="font-spartan font-semibold text-lg">{day.label}</h2>
                      <span className="text-sm text-white/80">
                        {dayBooked} booked · {dayLessons.length - dayBooked} open
                      </span>
                    </div>

                    <VenueEditor
                      key={`${day.dateKey}-${data.venues[day.dateKey] ?? ''}`}
                      hint={day.address ? `${day.address} (from Settings)` : `${day.venueHint} (address not shared yet)`}
                      value={data.venues[day.dateKey] ?? ''}
                      busy={busy === `venue-${day.dateKey}`}
                      onSave={(location) => act(`venue-${day.dateKey}`, { action: 'set-venue', dateKey: day.dateKey, location })}
                    />

                    <ul className="divide-y divide-text-dark/5">
                      {[
                        ...items.map((it) => ({ at: it.startMinutes, it })),
                        ...(day.events ?? []).map((ev) => ({ at: toMin(ev.start), ev })),
                      ]
                        .sort((a, b) => a.at - b.at)
                        .map((row, i, rows) => {
                          if ('ev' in row) {
                            return (
                              <li key={`ev-${row.ev.title}-${row.ev.start}`}>
                                <EventRow ev={row.ev} />
                              </li>
                            );
                          }
                          const it = row.it;
                          const prev = rows
                            .slice(0, i)
                            .reverse()
                            .find((r): r is { at: number; it: Item } => 'it' in r)?.it;
                          const newWindow = prev && prev.windowIndex !== it.windowIndex;
                          const key = it.kind === 'lesson' ? it.id : it.kind === 'gap' ? `g${it.dateKey}${it.start}` : `b${it.key}`;
                          return (
                            <li key={key}>
                              {newWindow && day.note && (
                                <div className="px-5 py-2 text-xs font-semibold text-center" style={{ backgroundColor: accentTint(0.08), color: ACCENT }}>
                                  {day.note}
                                </div>
                              )}
                              {it.kind === 'gap' ? (
                                <GapRow item={it} />
                              ) : it.kind === 'break' ? (
                                <BreakRow item={it} busy={busy === key} act={act} maxConsecutive={data.config.maxConsecutive} />
                              ) : (
                                <LessonRow
                                  slot={it}
                                  busy={busy === key}
                                  act={act}
                                  freeTargets={freeTargets}
                                  days={dayDefs(data.config)}
                                  maxConsecutive={data.config.maxConsecutive}
                                />
                              )}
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

function GapRow({ item }: { item: GapItem }) {
  return (
    <div className="px-5 py-2 flex items-center gap-3 bg-cloud-dancer/60">
      <TimeCol start={item.start} end={item.end} />
      <p className="flex-1 text-xs text-text-dark/50">⏳ {item.minutes} min free (too short for a lesson)</p>
    </div>
  );
}

function EventRow({ ev }: { ev: DayEvent }) {
  return (
    <div className="px-5 py-3 flex items-center gap-3" style={{ backgroundColor: 'rgba(139,92,246,0.08)' }}>
      <TimeCol start={ev.start} end={ev.end} />
      <div className="flex-1">
        <p className="text-sm font-semibold text-purple-800">📌 {ev.title}</p>
        {ev.location && <p className="text-xs text-purple-900/60">📍 {ev.location}</p>}
      </div>
    </div>
  );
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
      <label className="block text-[11px] uppercase tracking-widest text-text-dark/50 mb-1">Address students see for this day</label>
      <div className="flex gap-2">
        <input
          value={v}
          onChange={(e) => setV(e.target.value)}
          placeholder={hint}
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

function TimeCol({ start, end }: { start: string; end: string }) {
  return (
    <div className="w-[74px] shrink-0">
      <p className="font-spartan font-semibold text-base leading-none">{start}</p>
      <p className="text-[11px] text-text-dark/45 mt-1">to {end}</p>
    </div>
  );
}

const hatch = { background: 'repeating-linear-gradient(135deg, rgba(255,209,23,0.14) 0 6px, transparent 6px 12px)' };

function BreakRow({ item, busy, act, maxConsecutive }: { item: BreakItem; busy: boolean; act: Act; maxConsecutive: number }) {
  const key = `b${item.key}`;
  const lessonId = item.auto ? item.key.slice('auto:'.length) : '';
  return (
    <div className="px-5 py-3 flex items-center gap-3 flex-wrap" style={hatch}>
      <TimeCol start={item.start} end={item.end} />
      <div className="flex-1 min-w-[90px]">
        <p className="text-sm text-yellow-800 font-semibold">☕ {item.auto ? 'Auto break' : 'Break'}</p>
        {item.auto && <p className="text-[11px] text-yellow-900/60">after {maxConsecutive} in a row</p>}
      </div>
      <div className="flex items-center gap-2">
        <select
          aria-label="Break length"
          className={select}
          value={item.minutes}
          disabled={busy}
          onChange={(e) =>
            item.auto
              ? act(key, { action: 'make-break', slotId: lessonId, minutes: Number(e.target.value) })
              : act(key, { action: 'set-break-length', breakKey: item.key, minutes: Number(e.target.value) })
          }
        >
          {lengthOptions(item.maxMinutes, item.minutes).map((m) => (
            <option key={m} value={m}>{m} min</option>
          ))}
        </select>
        {/* Releasing only helps if a lesson fits before the next booking */}
        {(!item.auto || item.maxMinutes >= LESSON_MINUTES) && (
          <button
            className={btn}
            style={{ borderColor: ACCENT, color: ACCENT }}
            disabled={busy}
            onClick={() =>
              item.auto
                ? act(key, { action: 'release', slotId: lessonId })
                : act(key, { action: 'remove-break', breakKey: item.key })
            }
          >
            {busy ? <Spinner /> : item.auto ? 'Release' : 'Remove'}
          </button>
        )}
      </div>
    </div>
  );
}

function LessonRow({
  slot,
  busy,
  act,
  freeTargets,
  days,
  maxConsecutive,
}: {
  slot: LessonItem;
  busy: boolean;
  act: Act;
  freeTargets: LessonItem[];
  days: DayDef[];
  maxConsecutive: number;
}) {
  const [mode, setMode] = useState<'none' | 'cancel' | 'move' | 'address' | 'time'>('none');
  const [timeDay, setTimeDay] = useState(slot.dateKey);
  const [timeStart, setTimeStart] = useState(slot.start);
  const [timeLength, setTimeLength] = useState(slot.minutes);
  const [loc, setLoc] = useState(slot.booking?.location ?? '');
  const [target, setTarget] = useState('');

  if (slot.booking) {
    const b = slot.booking;
    const moves = [...b.notes.matchAll(/Moved from (.+?) by (kristen|admin)/g)];
    const lastMove = moves[moves.length - 1];
    return (
      <div className="px-5 py-3.5 flex gap-3" style={{ backgroundColor: accentTint(0.05) }}>
        <TimeCol start={slot.start} end={slot.end} />
        <div className="flex-1 min-w-0">
          <div className="flex flex-wrap items-center gap-x-2">
            <p className="font-semibold">{b.firstName} {b.surname}</p>
            <span className="font-mono text-[11px] text-text-dark/45">{b.code}</span>
            {b.people > 1 && (
              <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">👥 {b.people} people</span>
            )}
            {slot.minutes !== LESSON_MINUTES && (
              <span className="text-[11px] font-semibold px-1.5 py-0.5 rounded" style={{ backgroundColor: accentTint(0.15), color: ACCENT }}>
                {slot.minutes} min
              </span>
            )}
          </div>
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm mt-0.5">
            <a href={`tel:${b.phone.replace(/[^\d+]/g, '')}`} className="hover:underline" style={{ color: ACCENT }}>📱 {b.phone}</a>
            <a href={waLink(b.phone)} target="_blank" rel="noopener noreferrer" className="hover:underline text-green-700">WhatsApp</a>
            {b.email && <a href={`mailto:${b.email}`} className="hover:underline text-text-dark/60 truncate">{b.email}</a>}
          </div>
          {b.location && mode !== 'address' && <p className="text-xs text-text-dark/60 mt-1">📍 {b.location}</p>}
          {lastMove && <p className="text-xs text-text-dark/50 mt-1">↪ Moved from {lastMove[1]} ({lastMove[2] === 'admin' ? 'admin' : 'Kristen'})</p>}

          {mode === 'address' && (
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
                disabled={busy}
                onClick={async () => {
                  if (await act(slot.id, { action: 'set-lesson-location', slotId: slot.id, location: loc.trim() })) setMode('none');
                }}
              >
                Save
              </button>
            </div>
          )}

          {mode === 'time' && (
            <div className="mt-2 space-y-2">
              <div className="flex flex-wrap gap-2">
                <select value={timeDay} onChange={(e) => setTimeDay(e.target.value)} className="border border-text-dark/15 rounded-lg px-2 py-1.5 text-sm bg-white">
                  {days.map((d) => (
                    <option key={d.dateKey} value={d.dateKey}>{d.shortLabel}</option>
                  ))}
                </select>
                <input
                  type="time"
                  step={300}
                  value={timeStart}
                  onChange={(e) => setTimeStart(e.target.value)}
                  className="border border-text-dark/15 rounded-lg px-2 py-1.5 text-sm bg-white"
                />
                <select value={timeLength} onChange={(e) => setTimeLength(Number(e.target.value))} className="border border-text-dark/15 rounded-lg px-2 py-1.5 text-sm bg-white">
                  {[30, 45, 60, 75, 90].map((m) => (
                    <option key={m} value={m}>{m} min</option>
                  ))}
                </select>
              </div>
              <div className="flex gap-2">
                <button
                  className={btn}
                  style={{ borderColor: ACCENT, color: ACCENT }}
                  disabled={busy || !timeStart}
                  onClick={async () => {
                    if (await act(slot.id, { action: 'set-lesson-time', slotId: slot.id, dateKey: timeDay, start: timeStart, minutes: timeLength }))
                      setMode('none');
                  }}
                >
                  {busy ? <Spinner /> : 'Save time'}
                </button>
                <button className={`${btn} border-text-dark/15`} onClick={() => setMode('none')}>Back</button>
              </div>
              <p className="text-[11px] text-text-dark/50">Any start time and length inside your available times. {b.firstName} gets an email about the change.</p>
            </div>
          )}

          {mode === 'move' && (
            <div className="flex flex-wrap gap-2 mt-2">
              <select value={target} onChange={(e) => setTarget(e.target.value)} className="flex-1 min-w-0 border border-text-dark/15 rounded-lg px-2 py-1.5 text-sm bg-white">
                <option value="">Move to…</option>
                {days.map((d) => {
                  const opts = freeTargets.filter((t) => t.dateKey === d.dateKey);
                  if (!opts.length) return null;
                  return (
                    <optgroup key={d.dateKey} label={d.label}>
                      {opts.map((t) => (
                        <option key={t.id} value={t.id}>
                          {dayLabels(t.dateKey).shortLabel} · {t.start}–{t.end}
                          {t.state === 'auto-break' ? ' (auto break)' : ''}
                        </option>
                      ))}
                    </optgroup>
                  );
                })}
              </select>
              <button
                className={btn}
                style={{ borderColor: ACCENT, color: ACCENT }}
                disabled={busy || !target}
                onClick={async () => {
                  if (await act(slot.id, { action: 'move-lesson', slotId: slot.id, targetId: target })) setMode('none');
                }}
              >
                {busy ? <Spinner /> : 'Move'}
              </button>
              <button className={`${btn} border-text-dark/15`} onClick={() => setMode('none')}>Back</button>
              <p className="w-full text-[11px] text-text-dark/50">{b.firstName} gets an email about the change.</p>
            </div>
          )}

          {mode === 'cancel' && (
            <div className="flex gap-2 mt-2">
              <button className={`${btn} !bg-red-600 border-red-600 text-white`} disabled={busy} onClick={() => act(slot.id, { action: 'cancel-lesson', slotId: slot.id })}>
                {busy ? <Spinner /> : 'Yes, cancel it'}
              </button>
              <button className={`${btn} border-text-dark/15`} onClick={() => setMode('none')}>Keep</button>
            </div>
          )}

          {mode === 'none' && (
            <div className="flex flex-wrap gap-2 mt-2">
              <button className={btn} style={{ borderColor: ACCENT, color: ACCENT }} onClick={() => setMode('move')}>Move</button>
              <button
                className={btn}
                style={{ borderColor: ACCENT, color: ACCENT }}
                onClick={() => {
                  setTimeDay(slot.dateKey);
                  setTimeStart(slot.start);
                  setTimeLength(slot.minutes);
                  setMode('time');
                }}
              >
                Change time
              </button>
              <button className={`${btn} border-text-dark/15 text-text-dark/70`} onClick={() => setMode('address')}>
                {b.location ? 'Change address' : 'Custom address'}
              </button>
              <button className={`${btn} border-red-200 text-red-600`} onClick={() => setMode('cancel')}>Cancel lesson</button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const isAuto = slot.state === 'auto-break';
  return (
    <div className="px-5 py-3 flex items-center gap-3 flex-wrap" style={isAuto ? hatch : undefined}>
      <TimeCol start={slot.start} end={slot.end} />
      <p className={`flex-1 text-sm ${isAuto ? 'text-yellow-800 font-semibold' : 'text-text-dark/50'}`}>
        {isAuto ? `☕ Not bookable (would make ${maxConsecutive + 1} in a row)` : slot.released ? 'Open (auto break released)' : 'Open'}
      </p>
      <div className="flex items-center gap-2">
        <select
          aria-label="Make this a break"
          className={select}
          value=""
          disabled={busy}
          onChange={(e) => e.target.value && act(slot.id, { action: 'make-break', slotId: slot.id, minutes: Number(e.target.value) })}
        >
          <option value="">{isAuto ? 'Set length…' : 'Make break…'}</option>
          {lengthOptions(slot.maxBreakMinutes).map((m) => (
            <option key={m} value={m}>{m} min break</option>
          ))}
        </select>
        {isAuto && (
          <button className={btn} style={{ borderColor: ACCENT, color: ACCENT }} disabled={busy} onClick={() => act(slot.id, { action: 'release', slotId: slot.id })}>
            {busy ? <Spinner /> : 'Release'}
          </button>
        )}
        {!isAuto && slot.released && (
          <button className={`${btn} border-yellow-300 text-yellow-800`} disabled={busy} onClick={() => act(slot.id, { action: 'unrelease', slotId: slot.id })}>
            {busy ? <Spinner /> : 'Put break back'}
          </button>
        )}
      </div>
    </div>
  );
}
