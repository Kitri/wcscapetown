'use client';

import { useState } from 'react';
import { ACCENT, accentTint } from '@/components/kristen-privates/SlotPicker';
import { Spinner } from '@/components/kristen-privates/common';
import {
  DayConfig,
  GAP_MINUTES,
  LESSON_MINUTES,
  PrivatesConfig,
  STEP_MINUTES,
  dayLabels,
  toMinutes,
} from '@/lib/kristenPrivates/shared';

const input =
  'w-full border border-text-dark/15 rounded-lg px-3 py-2 text-sm bg-white focus:outline-none focus:border-[#1C8AD1]';
const label = 'block text-xs font-semibold text-text-dark/70 mb-1';

function lessonsThatFit(from: string, to: string): number {
  if (!from || !to) return 0;
  const span = toMinutes(to) - toMinutes(from);
  return span < LESSON_MINUTES ? 0 : Math.floor((span - LESSON_MINUTES) / STEP_MINUTES) + 1;
}

function nextDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + 1));
  return dt.toISOString().slice(0, 10);
}

export default function SettingsPanel({
  config,
  onSaved,
  onError,
}: {
  config: PrivatesConfig;
  onSaved: (schedule: unknown) => void;
  onError: (msg: string) => void;
}) {
  const [draft, setDraft] = useState<PrivatesConfig>(() => structuredClone(config));
  const [open, setOpen] = useState<string | null>('days');
  const [openDay, setOpenDay] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const dirty = JSON.stringify(draft) !== JSON.stringify(config);

  const update = (fn: (c: PrivatesConfig) => void) => {
    setSaved(false);
    setDraft((prev) => {
      const next = structuredClone(prev);
      fn(next);
      return next;
    });
  };
  const updateDay = (i: number, fn: (d: DayConfig) => void) => update((c) => fn(c.days[i]));

  const save = async () => {
    setSaving(true);
    onError('');
    try {
      const res = await fetch('/api/kristen-privates/schedule/settings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(draft),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error);
      setSaved(true);
      setDraft(structuredClone(json.config));
      onSaved(json);
    } catch (e) {
      onError(e instanceof Error && e.message ? e.message : 'Couldn’t save the settings.');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } finally {
      setSaving(false);
    }
  };

  const days = draft.days;

  return (
    <div className="space-y-3 pb-24">
      {saved && !dirty && (
        <div className="rounded-lg p-3 text-sm font-semibold" style={{ backgroundColor: accentTint(0.12), color: ACCENT }}>
          ✓ Settings saved. The booking page uses them straight away.
        </div>
      )}

      <Section id="days" title="Days & times" summary={`${days.length} day${days.length === 1 ? '' : 's'}`} open={open} setOpen={setOpen}>
        <p className="text-xs text-text-dark/60 mb-3">
          Lessons are {LESSON_MINUTES} min with a {GAP_MINUTES}-min changeover. Students can book any time that fits inside
          a window. You can&apos;t remove a time that already has a booked lesson; move or cancel it first.
        </p>
        <div className="space-y-2">
          {days.map((day, i) => {
            const labels = day.dateKey ? dayLabels(day.dateKey) : null;
            const fits = day.windows.reduce((n, [a, b]) => n + lessonsThatFit(a, b), 0);
            const isOpen = openDay === `${i}`;
            return (
              <div key={i} className="border border-text-dark/10 rounded-xl overflow-hidden">
                <button
                  type="button"
                  onClick={() => setOpenDay(isOpen ? null : `${i}`)}
                  className="w-full flex items-center justify-between gap-3 px-4 py-3 text-left bg-cloud-dancer/50"
                >
                  <span>
                    <span className="font-semibold">{labels?.label ?? 'New day'}</span>
                    <span className="block text-xs text-text-dark/55">
                      {day.windows.map(([a, b]) => `${a}–${b}`).join(', ')} · {fits} lesson{fits === 1 ? '' : 's'}
                      {day.venueHint ? ` · ${day.venueHint}` : ''}
                      {day.events?.length ? ` · ${day.events.map((ev) => ev.title || 'commitment').join(', ')}` : ''}
                    </span>
                  </span>
                  <span className="text-text-dark/40">{isOpen ? '▲' : '▼'}</span>
                </button>

                {isOpen && (
                  <div className="p-4 space-y-3">
                    <div className="grid sm:grid-cols-2 gap-3">
                      <div>
                        <label className={label}>Date</label>
                        <input type="date" className={input} value={day.dateKey} onChange={(e) => updateDay(i, (d) => void (d.dateKey = e.target.value))} />
                      </div>
                      <div>
                        <label className={label}>Venue students see before the address</label>
                        <input className={input} value={day.venueHint} placeholder="e.g. Clovelly" onChange={(e) => updateDay(i, (d) => void (d.venueHint = e.target.value))} />
                      </div>
                      <div className="sm:col-span-2">
                        <label className={label}>Address booked students get (leave blank until it&apos;s confirmed)</label>
                        <input
                          className={input}
                          value={day.address ?? ''}
                          placeholder="e.g. Havana Nights, Plumstead"
                          onChange={(e) => updateDay(i, (d) => void (d.address = e.target.value))}
                        />
                      </div>
                    </div>

                    <div>
                      <label className={label}>Available times</label>
                      <div className="space-y-2">
                        {day.windows.map(([a, b], w) => (
                          <div key={w} className="flex items-center gap-2">
                            <input
                              type="time"
                              step={300}
                              className={`${input} !w-auto`}
                              value={a}
                              onChange={(e) => updateDay(i, (d) => void (d.windows[w][0] = e.target.value))}
                            />
                            <span className="text-text-dark/50">to</span>
                            <input
                              type="time"
                              step={300}
                              className={`${input} !w-auto`}
                              value={b}
                              onChange={(e) => updateDay(i, (d) => void (d.windows[w][1] = e.target.value))}
                            />
                            <span className="text-xs text-text-dark/50 whitespace-nowrap">{lessonsThatFit(a, b)} lessons</span>
                            {day.windows.length > 1 && (
                              <button
                                type="button"
                                aria-label="Remove time window"
                                className="ml-auto text-red-500 text-sm px-2"
                                onClick={() => updateDay(i, (d) => void d.windows.splice(w, 1))}
                              >
                                ✕
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="mt-2 text-xs font-semibold"
                        style={{ color: ACCENT }}
                        onClick={() =>
                          updateDay(i, (d) => {
                            const last = d.windows[d.windows.length - 1]?.[1] ?? '13:00';
                            d.windows.push([last, last < '20:00' ? '21:00' : '23:00']);
                          })
                        }
                      >
                        + Add another time window
                      </button>
                    </div>

                    <div>
                      <label className={label}>Other commitments (not bookable, e.g. classes or socials)</label>
                      <div className="space-y-2">
                        {(day.events ?? []).map((ev, e) => (
                          <div key={e} className="rounded-lg border border-text-dark/10 p-2 space-y-2">
                            <div className="flex gap-2">
                              <input
                                className={input}
                                value={ev.title}
                                placeholder="e.g. All-level class"
                                onChange={(x) => updateDay(i, (d) => void (d.events![e].title = x.target.value))}
                              />
                              <button
                                type="button"
                                aria-label="Remove commitment"
                                className="text-red-500 text-sm px-2"
                                onClick={() => updateDay(i, (d) => void d.events!.splice(e, 1))}
                              >
                                ✕
                              </button>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <input
                                type="time"
                                step={300}
                                className={`${input} !w-auto`}
                                value={ev.start}
                                onChange={(x) => updateDay(i, (d) => void (d.events![e].start = x.target.value))}
                              />
                              <span className="text-text-dark/50">to</span>
                              <input
                                type="time"
                                step={300}
                                className={`${input} !w-auto`}
                                value={ev.end}
                                onChange={(x) => updateDay(i, (d) => void (d.events![e].end = x.target.value))}
                              />
                              <input
                                className={`${input} !w-auto flex-1 min-w-[140px]`}
                                value={ev.location ?? ''}
                                placeholder="Where (optional)"
                                onChange={(x) => updateDay(i, (d) => void (d.events![e].location = x.target.value))}
                              />
                            </div>
                          </div>
                        ))}
                      </div>
                      <button
                        type="button"
                        className="mt-2 text-xs font-semibold"
                        style={{ color: ACCENT }}
                        onClick={() =>
                          updateDay(i, (d) => {
                            (d.events ??= []).push({ title: '', start: '19:00', end: '20:00', location: d.venueHint });
                          })
                        }
                      >
                        + Add a commitment
                      </button>
                    </div>

                    <div>
                      <label className={label}>Note between time windows (optional)</label>
                      <input
                        className={input}
                        value={day.note ?? ''}
                        placeholder="e.g. Group intensive 15:00–17:00"
                        onChange={(e) => updateDay(i, (d) => void (d.note = e.target.value))}
                      />
                    </div>

                    <button
                      type="button"
                      className="text-xs font-semibold text-red-600"
                      onClick={() => {
                        update((c) => void c.days.splice(i, 1));
                        setOpenDay(null);
                      }}
                    >
                      Remove this day
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          className="mt-3 text-sm font-semibold px-4 py-2 rounded-lg border-2"
          style={{ borderColor: ACCENT, color: ACCENT }}
          onClick={() => {
            const last = days[days.length - 1];
            update((c) =>
              void c.days.push({
                dateKey: last ? nextDate(last.dateKey) : new Date().toISOString().slice(0, 10),
                venueHint: last?.venueHint ?? '',
                windows: [['13:00', '18:00']],
              })
            );
            setOpenDay(`${days.length}`);
          }}
        >
          + Add a day
        </button>
      </Section>

      <Section
        id="breaks"
        title="Automatic breaks"
        summary={draft.maxConsecutive > 0 ? `${draft.autoBreakMinutes} min after ${draft.maxConsecutive} in a row` : 'off'}
        open={open}
        setOpen={setOpen}
      >
        <label className={label}>Lessons in a row before an automatic break</label>
        <div className="flex items-center gap-3">
          <input
            type="number"
            min={0}
            max={20}
            className={`${input} !w-24`}
            value={draft.maxConsecutive}
            onChange={(e) => update((c) => void (c.maxConsecutive = Number(e.target.value)))}
          />
          <span className="text-xs text-text-dark/60">0 turns automatic breaks off.</span>
        </div>
        <label className={`${label} mt-4`}>Length of an automatic break</label>
        <select
          className={`${input} !w-auto`}
          value={draft.autoBreakMinutes}
          onChange={(e) => update((c) => void (c.autoBreakMinutes = Number(e.target.value)))}
        >
          {Array.from({ length: 23 }, (_, i) => 10 + i * 5).map((m) => (
            <option key={m} value={m}>{m} min</option>
          ))}
        </select>
        <p className="text-xs text-text-dark/60 mt-2">
          After that many lessons in a row, a break of this length is added and the open times after it move to fit.
          You can still change or release any single automatic break on the Schedule tab.
        </p>
      </Section>

      <Section id="rate" title="Rate & payment" summary={`$${draft.rateUsd} per lesson`} open={open} setOpen={setOpen}>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className={label}>Rate per {LESSON_MINUTES}-min lesson (USD)</label>
            <input
              type="number"
              min={1}
              className={input}
              value={draft.rateUsd}
              onChange={(e) => update((c) => void (c.rateUsd = Number(e.target.value)))}
            />
          </div>
          <div>
            <label className={label}>PayPal details students see</label>
            <input
              className={input}
              value={draft.paypal}
              placeholder="email or paypal.me/yourname"
              onChange={(e) => update((c) => void (c.paypal = e.target.value))}
            />
          </div>
        </div>
        <p className="text-xs text-text-dark/60 mt-2">
          Students see the rand equivalent at today&apos;s exchange rate. Leave PayPal blank to say you&apos;ll share your
          details yourself.
        </p>
      </Section>

      {dirty && (
        <div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-text-dark/10 shadow-[0_-8px_24px_rgba(0,0,0,0.08)]">
          <div className="max-w-[900px] mx-auto px-[5%] py-3 flex items-center justify-between gap-3">
            <p className="text-sm text-text-dark/70">You have unsaved changes</p>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setDraft(structuredClone(config));
                  onError('');
                }}
                className="text-sm px-4 py-2.5 rounded-lg font-semibold border border-text-dark/15"
              >
                Discard
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="text-sm px-5 py-2.5 rounded-lg font-semibold text-white disabled:opacity-60"
                style={{ backgroundColor: ACCENT }}
              >
                {saving ? <Spinner /> : 'Save settings'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Section({
  id,
  title,
  summary,
  open,
  setOpen,
  children,
}: {
  id: string;
  title: string;
  summary: string;
  open: string | null;
  setOpen: (v: string | null) => void;
  children: React.ReactNode;
}) {
  const isOpen = open === id;
  return (
    <section className="bg-white rounded-2xl shadow-sm overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen(isOpen ? null : id)}
        className="w-full flex items-center justify-between gap-3 px-5 py-4 text-left"
        aria-expanded={isOpen}
      >
        <span>
          <span className="font-spartan font-semibold text-lg">{title}</span>
          <span className="block text-xs text-text-dark/55">{summary}</span>
        </span>
        <span className="text-text-dark/40">{isOpen ? '▲' : '▼'}</span>
      </button>
      {isOpen && <div className="px-5 pb-5">{children}</div>}
    </section>
  );
}

