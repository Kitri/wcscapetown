'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import Image from 'next/image';
import Header from '@/components/Header';
import SlotPicker, { ACCENT, LengthToggle, accentTint, canBeLong, picksFrom } from '@/components/kristen-privates/SlotPicker';
import {
  Contact,
  ContactFields,
  PaymentNote,
  PriceLine,
  Spinner,
  ErrorBox,
  emptyContact,
  useAvailability,
} from '@/components/kristen-privates/common';
import { dateRangeLabel, formatRand, slotLabel, venueSummary } from '@/lib/kristenPrivates/shared';

export default function BookingClient() {
  const { avail, rate, config, error: loadError, reload } = useAvailability();
  const [selected, setSelected] = useState<Map<string, number>>(new Map());
  const [contact, setContact] = useState<Contact>(emptyContact);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<{ code: string; picks: Array<{ id: string; minutes: number }>; emailed: boolean } | null>(null);
  const [copied, setCopied] = useState(false);
  const formRef = useRef<HTMLDivElement>(null);
  const pickerRef = useRef<HTMLDivElement>(null);

  const toggle = (id: string) => {
    setError('');
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(id)) next.delete(id);
      else next.set(id, 45);
      return next;
    });
  };

  const setLength = (id: string, minutes: number) =>
    setSelected((prev) => {
      const next = new Map(prev);
      if (next.has(id)) next.set(id, minutes);
      return next;
    });

  const sortedPicks = picksFrom(selected).sort((a, b) => a.id.localeCompare(b.id));
  const pickMinutes = sortedPicks.map((p) => p.minutes);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (selected.size === 0) {
      setError('Pick at least one slot above first.');
      pickerRef.current?.scrollIntoView({ behavior: 'smooth' });
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/kristen-privates/book', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...contact, slots: sortedPicks }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Something went wrong. Please try again.');
        if (res.status === 409) {
          const unavailable: string[] = data.unavailable ?? [];
          setSelected((prev) => new Map([...prev].filter(([id]) => !unavailable.includes(id))));
          reload();
        }
        return;
      }
      setDone({ code: data.code, picks: sortedPicks, emailed: !!data.emailed });
      window.scrollTo({ top: 0, behavior: 'smooth' });
    } catch {
      setError('Something went wrong. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (done) {
    return (
      <>
        <Header />
        <main className="min-h-screen bg-cloud-dancer px-4 py-12">
          <div className="max-w-[520px] mx-auto bg-white rounded-2xl p-6 md:p-8 shadow-lg text-center">
            <div className="w-14 h-14 rounded-full flex items-center justify-center mx-auto mb-5" style={{ backgroundColor: accentTint(0.15) }}>
              <span className="text-2xl" style={{ color: ACCENT }}>✓</span>
            </div>
            <h1 className="font-spartan font-bold text-2xl mb-2">You&apos;re booked, {contact.firstName}!</h1>
            <p className="text-text-dark/70 mb-6">
              {done.emailed ? <>We&apos;ve emailed your booking code to {contact.email}. </> : <>Save your booking code. </>}
              You&apos;ll need it to view, change or cancel your lessons.
            </p>

            <div className="rounded-xl p-5 mb-3" style={{ backgroundColor: accentTint(0.08), border: `2px dashed ${accentTint(0.4)}` }}>
              <p className="text-xs uppercase tracking-widest text-text-dark/50 mb-1">Your booking code</p>
              <p className="font-mono font-bold text-3xl tracking-wider" style={{ color: ACCENT }}>{done.code}</p>
            </div>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(done.code).then(() => setCopied(true)).catch(() => {});
              }}
              className="text-sm font-semibold mb-6 hover:opacity-70"
              style={{ color: ACCENT }}
            >
              {copied ? 'Copied ✓' : 'Copy code'}
            </button>

            <div className="text-left bg-cloud-dancer rounded-xl p-4 mb-5">
              <p className="font-semibold text-sm mb-2">Your lessons</p>
              <ul className="text-sm space-y-1">
                {done.picks.map((p) => (
                  <li key={p.id}>• {slotLabel(p.id, p.minutes)}</li>
                ))}
              </ul>
              {contact.people > 1 && <p className="text-sm mt-2">👥 For {contact.people} people</p>}
              <p className="text-sm mt-3 text-text-dark/70">
                <PriceLine lessons={done.picks.length} rate={rate} minutes={done.picks.map((p) => p.minutes)} />
              </p>
            </div>

            <div className="text-left mb-6">
              <PaymentNote rate={rate} paypal={config?.paypal} />
            </div>

            <Link
              href={`/kristen-privates/manage?code=${encodeURIComponent(done.code)}`}
              className="block w-full text-white py-3.5 rounded-lg font-semibold hover:shadow-lg transition-all"
              style={{ backgroundColor: ACCENT }}
            >
              View my booking
            </Link>
            <p className="text-xs text-text-dark/50 mt-3">
              The venue address will show on your booking page closer to the time. Tip: screenshot this page.
            </p>
          </div>
        </main>
      </>
    );
  }

  return (
    <>
      <Header />
      <main className="pb-28">
        {/* Hero */}
        <section className="relative bg-text-dark text-white overflow-hidden">
          <div className="absolute inset-y-0 right-0 w-[45%] hidden md:block">
            <Image src="/images/pros/kristen.jpg" alt="Kristen Wallace" fill sizes="45vw" className="object-cover object-[50%_25%]" priority />
            <div className="absolute inset-0 bg-gradient-to-r from-text-dark via-text-dark/30 to-transparent" />
          </div>
          <div className="relative px-[5%] py-[56px] md:py-[80px]">
            <div className="max-w-[1100px] mx-auto">
              <div className="md:max-w-[55%]">
                <div className="inline-block text-white px-4 py-2 rounded-full font-semibold text-xs tracking-wider mb-5" style={{ backgroundColor: ACCENT }}>
                  PRIVATE LESSONS{config ? ` · ${dateRangeLabel(config).toUpperCase()}` : ''}
                </div>
                <h1 className="font-spartan font-bold text-[40px] md:text-[56px] leading-none mb-4">
                  Privates with<br />Kristen Wallace
                </h1>
                <p className="text-white/75 text-lg mb-8">One-on-one (or bring a partner) coaching while Kristen is in Cape Town.</p>
                <div className="flex flex-wrap gap-x-8 gap-y-4 text-sm mb-8">
                  <Info
                    label="Rate"
                    value={`$${rate?.usd ?? 90} / 45 min${rate ? ` (≈ ${formatRand(rate.zarRounded)})` : ''} · $${Math.round(((rate?.usd ?? 90) * 60) / 45)} / 60 min`}
                  />
                  <Info label="Payment" value="Cash or PayPal, to Kristen" />
                  {config && <Info label="Venue" value={venueSummary(config)} />}
                </div>
                <div className="flex flex-wrap items-center gap-4">
                  <button
                    onClick={() => pickerRef.current?.scrollIntoView({ behavior: 'smooth' })}
                    className="text-white px-7 py-3.5 rounded-lg font-semibold hover:-translate-y-0.5 hover:shadow-xl transition-all"
                    style={{ backgroundColor: ACCENT }}
                  >
                    Choose your slots
                  </button>
                  <Link href="/kristen-privates/manage" className="text-sm text-white/70 underline hover:text-white">
                    Already booked? Manage your booking
                  </Link>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Picker */}
        <section ref={pickerRef} className="px-[5%] py-[48px] bg-cloud-dancer scroll-mt-16">
          <div className="max-w-[1100px] mx-auto">
            <h2 className="font-spartan font-semibold text-[28px] md:text-[34px] mb-1">1. Pick your slots</h2>
            <p className="text-text-dark/65 mb-6">Tap a time to select it, tap again to unselect. You can book more than one.</p>
            {loadError && <ErrorBox>{loadError}</ErrorBox>}
            {!avail && !loadError && (
              <p className="text-text-dark/60 py-10 text-center">
                <Spinner /> Loading Kristen&apos;s availability…
              </p>
            )}
            {avail && config && <SlotPicker avail={avail} selected={selected} onToggle={toggle} config={config} />}
          </div>
        </section>

        {/* Details */}
        <section ref={formRef} className="px-[5%] py-[48px] scroll-mt-16" style={{ background: `linear-gradient(135deg, ${accentTint(0.1)}, ${accentTint(0.03)})` }}>
          <div className="max-w-[600px] mx-auto">
            <h2 className="font-spartan font-semibold text-[28px] md:text-[34px] mb-1">2. Your details</h2>
            <p className="text-text-dark/65 mb-6">We&apos;ll give you a booking code to view, change or cancel later.</p>
            <form onSubmit={submit} className="bg-white rounded-2xl p-6 md:p-8 shadow-lg space-y-5">
              {selected.size > 0 && (
                <div className="rounded-xl p-4 text-sm" style={{ backgroundColor: accentTint(0.08) }}>
                  <p className="font-semibold mb-1.5">Your picks</p>
                  <ul className="space-y-1.5 mb-2">
                    {sortedPicks.map((p) => (
                      <li key={p.id} className="flex flex-wrap items-center justify-between gap-2">
                        <span>{slotLabel(p.id, p.minutes)}</span>
                        <span className="flex items-center gap-2">
                          <LengthToggle
                            minutes={p.minutes}
                            canLong={!!avail && !!config && canBeLong(config, avail, selected, p.id)}
                            onChange={(m) => setLength(p.id, m)}
                          />
                          <button type="button" onClick={() => toggle(p.id)} className="text-xs underline text-text-dark/50 hover:text-red-600">
                            remove
                          </button>
                        </span>
                      </li>
                    ))}
                  </ul>
                  <p className="text-xs text-text-dark/55 mb-2">45 min is ${rate?.usd ?? 90}; 60 min is ${Math.round(((rate?.usd ?? 90) * 60) / 45)}.</p>
                  <PriceLine lessons={selected.size} rate={rate} minutes={pickMinutes} />
                </div>
              )}
              <ContactFields value={contact} onChange={setContact} />
              <PaymentNote rate={rate} paypal={config?.paypal} />
              {error && <ErrorBox>{error}</ErrorBox>}
              <button
                type="submit"
                disabled={submitting}
                className="w-full text-white py-4 rounded-lg font-semibold text-lg hover:-translate-y-0.5 hover:shadow-lg transition-all disabled:opacity-60 disabled:transform-none"
                style={{ backgroundColor: ACCENT }}
              >
                {submitting ? (
                  <>
                    <Spinner /> Booking…
                  </>
                ) : selected.size === 0 ? (
                  'Book lessons'
                ) : (
                  `Book ${selected.size} lesson${selected.size === 1 ? '' : 's'}`
                )}
              </button>
              <p className="text-xs text-text-dark/50 text-center">No payment now. You&apos;ll pay Kristen directly.</p>
            </form>
            <p className="text-center text-sm text-text-dark/60 mt-6">
              Questions? Email{' '}
              <a href="mailto:hello@wcscapetown.co.za" className="hover:underline" style={{ color: ACCENT }}>
                hello@wcscapetown.co.za
              </a>
            </p>
          </div>
        </section>

        {/* Sticky summary */}
        {selected.size > 0 && (
          <div className="fixed bottom-0 inset-x-0 z-40 bg-white/95 backdrop-blur border-t border-text-dark/10 shadow-[0_-8px_24px_rgba(0,0,0,0.08)]">
            <div className="max-w-[1100px] mx-auto px-[5%] py-3 flex items-center justify-between gap-3">
              <p className="text-sm">
                <PriceLine lessons={selected.size} rate={rate} minutes={pickMinutes} />
              </p>
              <button
                onClick={() => formRef.current?.scrollIntoView({ behavior: 'smooth' })}
                className="shrink-0 text-white px-5 py-2.5 rounded-lg font-semibold text-sm"
                style={{ backgroundColor: ACCENT }}
              >
                Continue
              </button>
            </div>
          </div>
        )}
      </main>
    </>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-white/50 uppercase tracking-widest text-[10px] mb-1">{label}</p>
      <p className="font-semibold">{value}</p>
    </div>
  );
}
