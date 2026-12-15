'use client';

import { Suspense, useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import Header from '@/components/Header';
import SlotPicker, { ACCENT, LengthToggle, accentTint, canBeLong, picksFrom } from '@/components/kristen-privates/SlotPicker';
import {
  Contact,
  ContactFields,
  ErrorBox,
  PaymentNote,
  PriceLine,
  Spinner,
  useAvailability,
} from '@/components/kristen-privates/common';
import { PrivatesConfig, RateInfo, normalizeCode, slotLabel, sortSlotIds } from '@/lib/kristenPrivates/shared';

type BookedSlot = {
  id: string;
  dateKey: string;
  dayLabel: string;
  start: string;
  end: string;
  minutes: number;
  location: string;
  movedFrom: string | null;
  movedBy: 'kristen' | 'admin' | null;
  cancelledBy: string | null;
};
type Booking = Contact & {
  code: string;
  slots: BookedSlot[];
  cancelledByOrganiser: BookedSlot[];
  rate: RateInfo;
  config: PrivatesConfig;
};

function ManageInner() {
  const params = useSearchParams();
  const router = useRouter();
  const initial = params.get('code') ?? '';
  const [codeInput, setCodeInput] = useState(initial);
  const [code, setCode] = useState(normalizeCode(initial));
  const [booking, setBooking] = useState<Booking | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'view' | 'edit' | 'cancelled'>('view');
  const [notice, setNotice] = useState('');

  const load = useCallback(async (c: string) => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch(`/api/kristen-privates/booking?code=${encodeURIComponent(c)}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) {
        setBooking(null);
        setError(data.error || 'Something went wrong.');
      } else {
        setBooking(data);
      }
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (code) load(code);
  }, [code, load]);

  const lookup = (e: React.FormEvent) => {
    e.preventDefault();
    const c = normalizeCode(codeInput);
    if (!c) {
      setError('Booking codes look like KW-AB12CD.');
      return;
    }
    setMode('view');
    setNotice('');
    setCode(c);
    router.replace(`/kristen-privates/manage?code=${encodeURIComponent(c)}`);
    if (c === code) load(c);
  };

  return (
    <>
      <Header />
      <main className="min-h-screen bg-cloud-dancer px-[5%] py-10 pb-28">
        <div className={`mx-auto ${mode === 'edit' ? 'max-w-[1100px]' : 'max-w-[640px]'}`}>
          <Link href="/kristen-privates" className="text-sm font-semibold hover:opacity-70" style={{ color: ACCENT }}>
            ← Private lessons with Kristen
          </Link>
          <h1 className="font-spartan font-bold text-[32px] md:text-[40px] mt-3 mb-6">Your booking</h1>

          {mode === 'cancelled' ? (
            <div className="bg-white rounded-2xl p-6 shadow-sm text-center">
              <p className="font-semibold text-lg mb-2">Your booking has been cancelled.</p>
              <p className="text-text-dark/65 mb-5">Your slots are free for others to book again.</p>
              <Link href="/kristen-privates" className="inline-block text-white px-6 py-3 rounded-lg font-semibold" style={{ backgroundColor: ACCENT }}>
                Book again
              </Link>
            </div>
          ) : (
            <>
              {(!booking || error) && (
                <form onSubmit={lookup} className="bg-white rounded-2xl p-6 shadow-sm mb-6 max-w-[640px]">
                  <label className="block text-sm font-semibold mb-1">Booking code</label>
                  <div className="flex gap-2">
                    <input
                      value={codeInput}
                      onChange={(e) => setCodeInput(e.target.value)}
                      placeholder="KW-AB12CD"
                      className="flex-1 min-w-0 border-2 border-text-dark/15 rounded-lg px-4 py-3 font-mono uppercase focus:outline-none focus:border-[#1C8AD1]"
                      autoCapitalize="characters"
                    />
                    <button type="submit" disabled={loading} className="text-white px-5 rounded-lg font-semibold disabled:opacity-60" style={{ backgroundColor: ACCENT }}>
                      {loading ? <Spinner /> : 'Find'}
                    </button>
                  </div>
                  {error && <div className="mt-4"><ErrorBox>{error}</ErrorBox></div>}
                </form>
              )}

              {loading && !booking && (
                <p className="text-center text-text-dark/60 py-8">
                  <Spinner /> Loading your booking…
                </p>
              )}

              {booking && mode === 'view' && (
                <BookingView
                  booking={booking}
                  notice={notice}
                  onChanged={async (msg) => {
                    await load(booking.code);
                    setNotice(msg);
                  }}
                  onEdit={() => {
                    setNotice('');
                    setMode('edit');
                  }}
                  onCancelled={() => setMode('cancelled')}
                />
              )}

              {booking && mode === 'edit' && (
                <EditBooking
                  booking={booking}
                  onClose={() => setMode('view')}
                  onSaved={async () => {
                    await load(booking.code);
                    setNotice('Your changes are saved.');
                    setMode('view');
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />
              )}
            </>
          )}
        </div>
      </main>
    </>
  );
}

function BookingView({
  booking,
  notice,
  onEdit,
  onCancelled,
  onChanged,
}: {
  booking: Booking;
  notice: string;
  onEdit: () => void;
  onCancelled: () => void;
  onChanged: (notice: string) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [confirmOne, setConfirmOne] = useState<string | null>(null);
  const [busyOne, setBusyOne] = useState<string | null>(null);

  const cancelOne = async (id: string) => {
    if (booking.slots.length === 1) return cancel();
    setBusyOne(id);
    setError('');
    try {
      const res = await fetch('/api/kristen-privates/booking', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          code: booking.code,
          firstName: booking.firstName,
          surname: booking.surname,
          phone: booking.phone,
          email: booking.email,
          people: booking.people,
          slots: booking.slots.filter((x) => x.id !== id).map((x) => ({ id: x.id, minutes: x.minutes })),
        }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Something went wrong.');
      else {
        setConfirmOne(null);
        await onChanged(`Cancelled your ${slotLabel(id, booking.slots.find((x) => x.id === id)?.minutes)} lesson.`);
      }
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setBusyOne(null);
    }
  };

  const cancel = async () => {
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/kristen-privates/booking', {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: booking.code }),
      });
      const data = await res.json();
      if (!res.ok) setError(data.error || 'Something went wrong.');
      else onCancelled();
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  const byDay = booking.slots.reduce<Record<string, BookedSlot[]>>((acc, s) => {
    (acc[s.dateKey] ??= []).push(s);
    return acc;
  }, {});

  return (
    <div className="space-y-5">
      {notice && (
        <div className="rounded-lg p-3 text-sm font-semibold" style={{ backgroundColor: accentTint(0.12), color: ACCENT }}>
          ✓ {notice}
        </div>
      )}

      <div className="bg-white rounded-2xl p-6 shadow-sm">
        <div className="flex flex-wrap items-start justify-between gap-3 mb-5">
          <div>
            <p className="text-sm text-text-dark/55">Hi {booking.firstName} 👋</p>
            <p className="font-spartan font-semibold text-xl">
              {booking.slots.length} lesson{booking.slots.length === 1 ? '' : 's'} with Kristen
            </p>
          </div>
          <div className="text-right">
            <p className="text-[10px] uppercase tracking-widest text-text-dark/45">Booking code</p>
            <p className="font-mono font-bold text-lg" style={{ color: ACCENT }}>{booking.code}</p>
          </div>
        </div>

        {booking.cancelledByOrganiser.length > 0 && (
          <div className="rounded-lg p-3 mb-4 text-sm bg-yellow-50 border border-yellow-200">
            <p className="font-semibold text-yellow-800 mb-1">
              {booking.cancelledByOrganiser.every((s) => s.cancelledBy === 'kristen') ? 'Kristen' : 'The organisers'} cancelled{' '}
              {booking.cancelledByOrganiser.length === 1 ? 'a lesson' : 'some lessons'}:
            </p>
            <ul className="text-yellow-900/80">
              {booking.cancelledByOrganiser.map((s) => (
                <li key={s.id}>• {slotLabel(s.id, s.minutes)}</li>
              ))}
            </ul>
            <p className="text-yellow-900/70 mt-1">You can pick a new time with “Change lessons”.</p>
          </div>
        )}

        {booking.slots.length === 0 ? (
          <p className="text-text-dark/65">You have no active lessons on this booking.</p>
        ) : (
          <div className="space-y-4">
            {Object.entries(byDay).map(([dateKey, slots]) => (
              <div key={dateKey} className="rounded-xl border border-text-dark/10 overflow-hidden">
                <div className="px-4 py-2.5 font-semibold text-sm text-white" style={{ backgroundColor: ACCENT }}>
                  {slots[0].dayLabel}
                </div>
                <div className="p-4 space-y-3">
                  <ul className="space-y-2">
                    {slots.map((s) => (
                      <li key={s.id} className="flex flex-wrap items-center gap-2">
                        <span className="font-spartan font-semibold rounded-lg px-3 py-1.5" style={{ backgroundColor: accentTint(0.1) }}>
                          {s.start}–{s.end}
                        </span>
                        {s.movedFrom && (
                          <span className="w-full order-last text-xs text-text-dark/55">
                            ↪ {s.movedBy === 'admin' ? 'Moved by the organisers' : 'Kristen moved this'} (was {s.movedFrom})
                          </span>
                        )}
                        <span className="ml-auto">
                          {confirmOne === s.id ? (
                            <span className="flex gap-1.5">
                              <button
                                onClick={() => cancelOne(s.id)}
                                disabled={!!busyOne || busy}
                                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-red-600 text-white disabled:opacity-60"
                              >
                                {busyOne === s.id || (busy && booking.slots.length === 1) ? <Spinner /> : 'Yes, cancel'}
                              </button>
                              <button onClick={() => setConfirmOne(null)} className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-text-dark/15">
                                Keep
                              </button>
                            </span>
                          ) : (
                            <button
                              onClick={() => setConfirmOne(s.id)}
                              className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-red-200 text-red-600 hover:bg-red-50"
                            >
                              Cancel this lesson
                            </button>
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                  {[...new Set(slots.map((s) => s.location))].map((loc) => (
                    <p key={loc} className="text-sm text-text-dark/75 whitespace-pre-line">
                      📍 {loc}
                      {slots.length > 1 && new Set(slots.map((s) => s.location)).size > 1 && (
                        <span className="text-text-dark/50">
                          {' '}
                          ({slots.filter((s) => s.location === loc).map((s) => s.start).join(', ')})
                        </span>
                      )}
                    </p>
                  ))}
                </div>
              </div>
            ))}
            <p className="text-sm">
              <PriceLine lessons={booking.slots.length} rate={booking.rate} minutes={booking.slots.map((s) => s.minutes)} />
            </p>
          </div>
        )}
      </div>

      <PaymentNote rate={booking.rate} paypal={booking.config.paypal} />

      <div className="bg-white rounded-2xl p-6 shadow-sm text-sm">
        <p className="font-semibold mb-2">Your contact details</p>
        <p>{booking.firstName} {booking.surname}</p>
        <p>📱 {booking.phone}</p>
        <p>👥 {booking.people > 1 ? `${booking.people} people` : 'Just you'}</p>
        {booking.email && <p>✉️ {booking.email}</p>}
      </div>

      {error && <ErrorBox>{error}</ErrorBox>}

      <div className="flex flex-col sm:flex-row gap-3">
        <button onClick={onEdit} className="flex-1 text-white py-3.5 rounded-lg font-semibold hover:shadow-lg" style={{ backgroundColor: ACCENT }}>
          Change lessons or details
        </button>
        {!confirming ? (
          <button onClick={() => setConfirming(true)} className="flex-1 py-3.5 rounded-lg font-semibold border-2 border-red-200 text-red-600 hover:bg-red-50">
            Cancel all lessons
          </button>
        ) : (
          <div className="flex-1 flex gap-2">
            <button onClick={cancel} disabled={busy} className="flex-1 py-3.5 rounded-lg font-semibold bg-red-600 text-white disabled:opacity-60">
              {busy ? <Spinner /> : 'Yes, cancel all'}
            </button>
            <button onClick={() => setConfirming(false)} className="px-4 rounded-lg font-semibold border-2 border-text-dark/15">
              Keep
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

function EditBooking({ booking, onClose, onSaved }: { booking: Booking; onClose: () => void; onSaved: () => void }) {
  const { avail, rate, config, error: loadError, reload } = useAvailability(booking.code);
  const [selected, setSelected] = useState<Map<string, number>>(() => new Map(booking.slots.map((s) => [s.id, s.minutes])));
  const [contact, setContact] = useState<Contact>({
    firstName: booking.firstName,
    surname: booking.surname,
    phone: booking.phone,
    email: booking.email,
    people: booking.people ?? 1,
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(id)) next.delete(id);
      else next.set(id, booking.slots.find((s) => s.id === id)?.minutes ?? 45);
      return next;
    });
  const setLength = (id: string, minutes: number) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(id)) next.set(id, minutes);
      return next;
    });

  const sortedPicks = picksFrom(selected).sort((a, b) => a.id.localeCompare(b.id));
  const original = new Map(booking.slots.map((s) => [s.id, s.minutes]));
  const added = sortedPicks.filter((p) => !original.has(p.id));
  const removed = sortSlotIds([...original.keys()].filter((id) => !selected.has(id)));
  const resized = sortedPicks.filter((p) => original.has(p.id) && original.get(p.id) !== p.minutes);

  const save = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selected.size === 0) {
      setError('You’ve unselected every lesson. To cancel, go back and use “Cancel all lessons”.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      const res = await fetch('/api/kristen-privates/booking', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: booking.code, ...contact, slots: sortedPicks }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Something went wrong.');
        if (res.status === 409) reload();
        return;
      }
      onSaved();
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} className="space-y-6">
      <div>
        <h2 className="font-spartan font-semibold text-2xl mb-1">Change your lessons</h2>
        <p className="text-text-dark/65 mb-5">Your current lessons are selected. Tap to unselect, or tap new times to add them.</p>
        {loadError && <ErrorBox>{loadError}</ErrorBox>}
        {!avail && !loadError && (
          <p className="text-text-dark/60 py-8 text-center">
            <Spinner /> Loading…
          </p>
        )}
        {avail && <SlotPicker avail={avail} selected={selected} onToggle={toggle} config={config ?? booking.config} />}
      </div>

      <div className="max-w-[640px] bg-white rounded-2xl p-6 shadow-sm space-y-5">
        {sortedPicks.length > 0 && (
          <div className="text-sm">
            <p className="font-semibold mb-1.5">Your lessons</p>
            <ul className="space-y-1.5">
              {sortedPicks.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                  <span>{slotLabel(p.id, p.minutes)}</span>
                  {p.minutes === 45 || p.minutes === 60 ? (
                    <LengthToggle
                      minutes={p.minutes}
                      canLong={!!avail && canBeLong(config ?? booking.config, avail, selected, p.id)}
                      onChange={(m) => setLength(p.id, m)}
                    />
                  ) : (
                    <span className="text-xs text-text-dark/55">{p.minutes} min (set by Kristen)</span>
                  )}
                </li>
              ))}
            </ul>
          </div>
        )}
        {(added.length > 0 || removed.length > 0 || resized.length > 0) && (
          <div className="text-sm rounded-xl p-4" style={{ backgroundColor: accentTint(0.08) }}>
            {added.length > 0 && <p><strong>Adding:</strong> {added.map((p) => slotLabel(p.id, p.minutes)).join('; ')}</p>}
            {resized.length > 0 && <p><strong>Changing length:</strong> {resized.map((p) => slotLabel(p.id, p.minutes)).join('; ')}</p>}
            {removed.length > 0 && <p><strong>Removing:</strong> {removed.map((id) => slotLabel(id, booking.slots.find((x) => x.id === id)?.minutes)).join('; ')}</p>}
          </div>
        )}
        <ContactFields value={contact} onChange={setContact} requireEmail={!!booking.email} />
        {error && <ErrorBox>{error}</ErrorBox>}
        <div className="flex gap-3">
          <button type="submit" disabled={busy} className="flex-1 text-white py-3.5 rounded-lg font-semibold disabled:opacity-60" style={{ backgroundColor: ACCENT }}>
            {busy ? <Spinner /> : 'Save changes'}
          </button>
          <button type="button" onClick={onClose} className="px-5 rounded-lg font-semibold border-2 border-text-dark/15">
            Back
          </button>
        </div>
      </div>

      <div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-text-dark/10">
        <div className="max-w-[1100px] mx-auto px-[5%] py-3 flex items-center justify-between gap-3 text-sm">
          <PriceLine
            lessons={selected.size}
            rate={rate ?? booking.rate}
            minutes={sortedPicks.map((p) => p.minutes)}
          />
          <button type="submit" disabled={busy} className="shrink-0 text-white px-5 py-2.5 rounded-lg font-semibold disabled:opacity-60" style={{ backgroundColor: ACCENT }}>
            Save
          </button>
        </div>
      </div>
    </form>
  );
}

export default function ManageClient() {
  return (
    <Suspense>
      <ManageInner />
    </Suspense>
  );
}
