'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  PrivatesConfig,
  PublicAvailability,
  RateInfo,
  formatRand,
  formatMinutes,
  priceUsd,
  priceZar,
} from '@/lib/kristenPrivates/shared';
import { ACCENT } from './SlotPicker';

export type Contact = { firstName: string; surname: string; phone: string; email: string; people: number };
export const emptyContact: Contact = { firstName: '', surname: '', phone: '', email: '', people: 1 };

export function useAvailability(code?: string) {
  const [avail, setAvail] = useState<PublicAvailability | null>(null);
  const [rate, setRate] = useState<RateInfo | null>(null);
  const [config, setConfig] = useState<PrivatesConfig | null>(null);
  const [error, setError] = useState('');

  const reload = useCallback(async () => {
    try {
      const res = await fetch(`/api/kristen-privates/availability${code ? `?code=${encodeURIComponent(code)}` : ''}`, {
        cache: 'no-store',
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error);
      setAvail(data.avail);
      setRate(data.rate);
      setConfig(data.config);
      setError('');
      return data.avail as PublicAvailability;
    } catch (e) {
      setError(e instanceof Error && e.message ? e.message : 'Couldn’t load availability.');
      return null;
    }
  }, [code]);

  useEffect(() => {
    reload();
  }, [reload]);

  return { avail, rate, config, error, reload };
}

const inputClass =
  'w-full border-2 border-text-dark/15 rounded-lg px-4 py-3 focus:outline-none focus:border-[#1C8AD1] transition-colors';

export function ContactFields({
  value,
  onChange,
  requireEmail = true,
}: {
  value: Contact;
  onChange: (c: Contact) => void;
  requireEmail?: boolean;
}) {
  const set = (k: 'firstName' | 'surname' | 'phone' | 'email') => (e: React.ChangeEvent<HTMLInputElement>) =>
    onChange({ ...value, [k]: e.target.value });
  return (
    <div className="space-y-4">
      <div>
        <label className="block text-sm font-semibold mb-1">How many people? *</label>
        <div className="inline-flex rounded-lg border-2 border-text-dark/15 overflow-hidden" role="group" aria-label="Number of people">
          {[1, 2, 3, 4].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => onChange({ ...value, people: n })}
              aria-pressed={value.people === n}
              className="px-5 py-2.5 font-semibold text-sm border-r-2 border-text-dark/10 last:border-r-0"
              style={value.people === n ? { backgroundColor: ACCENT, color: 'white' } : { backgroundColor: 'white' }}
            >
              {n}
            </button>
          ))}
        </div>
        <p className="text-xs text-text-dark/55 mt-1">
          Sharing with friends? Up to 4 people can share a lesson; the price is per lesson, so you can split it. We only need
          your details.
        </p>
      </div>
      <div className="grid sm:grid-cols-2 gap-4">
        <div>
          <label className="block text-sm font-semibold mb-1">First name *</label>
          <input required value={value.firstName} onChange={set('firstName')} className={inputClass} placeholder="Jane" autoComplete="given-name" />
        </div>
        <div>
          <label className="block text-sm font-semibold mb-1">Surname *</label>
          <input required value={value.surname} onChange={set('surname')} className={inputClass} placeholder="Smith" autoComplete="family-name" />
        </div>
      </div>
      <div>
        <label className="block text-sm font-semibold mb-1">Cellphone number *</label>
        <input
          required
          type="tel"
          value={value.phone}
          onChange={set('phone')}
          className={inputClass}
          placeholder="082 123 4567"
          autoComplete="tel"
        />
        <p className="text-xs text-text-dark/55 mt-1">Only Kristen sees this, in case she needs to move a lesson. WhatsApp-friendly is best.</p>
      </div>
      <div>
        <label className="block text-sm font-semibold mb-1">
          Email {requireEmail ? '*' : <span className="font-normal text-text-dark/50">(optional)</span>}
        </label>
        <input
          type="email"
          required={requireEmail}
          value={value.email}
          onChange={set('email')}
          className={inputClass}
          placeholder="jane@example.com"
          autoComplete="email"
        />
        <p className="text-xs text-text-dark/55 mt-1">We&apos;ll email you your booking code, and again if anything changes.</p>
      </div>
    </div>
  );
}

export function PriceLine({ lessons, rate, minutes }: { lessons: number; rate: RateInfo | null; minutes?: number[] }) {
  const mins = minutes ?? Array.from({ length: lessons }, () => 45);
  if (lessons === 0) return <span>No lessons selected</span>;
  return (
    <span>
      <strong>
        {lessons} lesson{lessons === 1 ? '' : 's'}
      </strong>{' '}
      · {formatMinutes(mins.reduce((a, b) => a + b, 0))} ·{' '}
      <strong>${rate ? priceUsd(mins, rate) : mins.length * 90}</strong>
      {rate && <span className="opacity-75"> (≈ {formatRand(priceZar(mins, rate))})</span>}
    </span>
  );
}

export function PaymentNote({ rate, paypal }: { rate: RateInfo | null; paypal?: string }) {
  const paypalLink = paypal && /^https?:\/\//.test(paypal) ? paypal : paypal && /^paypal\.me\//i.test(paypal) ? `https://${paypal}` : '';
  return (
    <div className="rounded-xl p-4 text-sm space-y-1.5" style={{ backgroundColor: 'rgba(28,138,209,0.08)' }}>
      <p className="font-semibold" style={{ color: ACCENT }}>
        💳 Paying Kristen
      </p>
      <p className="text-text-dark/80">
        ${rate?.usd ?? 90} per 45-minute lesson{rate ? `, about ${formatRand(rate.zarRounded)} at today’s rate` : ''}. You pay Kristen
        directly, not WCS Cape Town:
      </p>
      <ul className="text-text-dark/80 list-disc pl-5">
        <li>Cash in rand (the equivalent on the day), or</li>
        <li>
          PayPal
          {!paypal ? (
            ' (Kristen will share her details)'
          ) : paypalLink ? (
            <>
              :{' '}
              <a href={paypalLink} target="_blank" rel="noopener noreferrer" className="underline font-semibold" style={{ color: ACCENT }}>
                {paypal.replace(/^https?:\/\//, '')}
              </a>
            </>
          ) : (
            <>
              : <strong>{paypal}</strong>
            </>
          )}
        </li>
      </ul>
    </div>
  );
}

export function Spinner() {
  return <span className="inline-block animate-spin h-4 w-4 border-2 border-current border-t-transparent rounded-full align-[-2px]" />;
}

export function ErrorBox({ children }: { children: React.ReactNode }) {
  return <div className="bg-red-50 border border-red-200 rounded-lg p-3 text-red-700 text-sm mb-4">{children}</div>;
}
