'use client';

import { useCallback, useEffect, useState } from 'react';
import Header from '@/components/Header';
import VideoEmbed from '@/components/routine-vote/VideoEmbed';
import { Ballot, RoutineConfig, pairName, videoPairs } from '@/lib/routineVote/shared';

type PublicConfig = Omit<RoutineConfig, 'round'>;
const DEVICE_KEY = 'wcs_routine_vote_device';

function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = (crypto.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2, 12)}`).replace(/[^\w-]/g, '');
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

const ordinal = (n: number) => ['1st', '2nd', '3rd', '4th', '5th', '6th'][n] ?? `${n + 1}th`;

type Draft = { videoPicks: (string | null)[]; leadRank: number[]; followRank: number[]; best: string | null };

function emptyDraft(cfg: PublicConfig): Draft {
  return { videoPicks: cfg.videos.map(() => null), leadRank: [], followRank: [], best: null };
}

/** Tap names in order: first tap = 1st. Tap again to take it out. */
function RankPicker({
  names,
  order,
  onChange,
}: {
  names: string[];
  order: number[];
  onChange: (next: number[]) => void;
}) {
  const toggle = (i: number) => onChange(order.includes(i) ? order.filter((x) => x !== i) : [...order, i]);
  return (
    <div className="space-y-2">
      {names.map((name, i) => {
        const rank = order.indexOf(i);
        const picked = rank >= 0;
        return (
          <button
            key={i}
            onClick={() => toggle(i)}
            aria-pressed={picked}
            className={`flex w-full items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-[16px] transition-colors ${
              picked ? 'border-pink-accent bg-pink-accent/10' : 'border-transparent bg-white'
            }`}
          >
            <span
              className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold ${
                picked ? 'bg-pink-accent text-white' : 'border-2 border-text-dark/20 text-text-dark/40'
              }`}
            >
              {picked ? ordinal(rank) : ''}
            </span>
            <span className="font-medium">{name}</span>
          </button>
        );
      })}
      {order.length > 0 && (
        <button onClick={() => onChange([])} className="pt-1 text-sm text-text-dark/60 underline">
          Start this ranking again
        </button>
      )}
    </div>
  );
}

/** Pick exactly one. */
function ChoiceList({
  options,
  value,
  onChange,
}: {
  options: Array<{ id: string; label: string }>;
  value: string | null;
  onChange: (id: string) => void;
}) {
  return (
    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
      {options.map((o) => {
        const picked = value === o.id;
        return (
          <button
            key={o.id}
            onClick={() => onChange(o.id)}
            aria-pressed={picked}
            className={`flex items-center gap-3 rounded-xl border-2 px-4 py-3 text-left text-[16px] transition-colors ${
              picked ? 'border-pink-accent bg-pink-accent/10' : 'border-transparent bg-white'
            }`}
          >
            <span
              className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 ${
                picked ? 'border-pink-accent' : 'border-text-dark/25'
              }`}
            >
              {picked && <span className="h-3 w-3 rounded-full bg-pink-accent" />}
            </span>
            <span className="font-medium">{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}

export default function VoteClient() {
  const [cfg, setCfg] = useState<PublicConfig | null>(null);
  const [myVote, setMyVote] = useState<Ballot | null>(null);
  const [lineup, setLineup] = useState<string[] | null>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  /** null = not voting; 0 = intro; 1..videos = videos; then leads, follows, best */
  const [step, setStep] = useState<number | null>(null);
  const [loadError, setLoadError] = useState('');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    setLoadError('');
    try {
      const res = await fetch(`/api/routine-vote?device=${encodeURIComponent(deviceId())}`, { cache: 'no-store' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Something went wrong');
      setCfg(data.config);
      setMyVote(data.myVote);
      setLineup(data.lineup);
      if (data.config.open && !data.myVote) {
        setDraft(emptyDraft(data.config));
        setStep(0);
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : 'Something went wrong');
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const goTo = (n: number | null) => {
    setError('');
    setStep(n);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const shell = (children: React.ReactNode) => (
    <>
      <Header />
      <main className="mx-auto max-w-[720px] px-5 pb-32 pt-6">{children}</main>
    </>
  );

  if (loadError) {
    return shell(
      <div className="rounded-2xl bg-pink-accent/10 p-6 text-center">
        <p className="mb-4">{loadError}</p>
        <button onClick={load} className="rounded-full bg-text-dark px-6 py-3 font-semibold text-cloud-dancer">
          Try again
        </button>
      </div>,
    );
  }
  if (!cfg) return shell(<p className="py-20 text-center text-text-dark/60">Loading…</p>);

  const nVideos = cfg.videos.length;
  const LEADS = nVideos + 1;
  const FOLLOWS = nVideos + 2;
  const BEST = nVideos + 3;
  const totalSteps = BEST; // steps 1..BEST are counted; 0 is the intro

  const title = (
    <>
      <h1 className="font-spartan text-3xl font-bold leading-tight md:text-4xl">{cfg.title}</h1>
      <p className="mt-1 text-lg text-text-dark/70">
        {lineup ? 'Thank you for voting!' : 'Help us pick the 3 couples for the salsa festival'}
      </p>
    </>
  );

  // ── Not voting: thank-you / closed / results ──────────────────────────────
  if (step === null || !draft) {
    return shell(
      <>
        {title}
        {lineup && (
          <div className="mt-6 rounded-2xl bg-yellow-accent/30 p-5 text-[16px] leading-relaxed">
            <h2 className="font-spartan text-2xl font-bold">Our performing couples 🎉</h2>
            {cfg.resultsThanks && <p className="mt-3 whitespace-pre-line">{cfg.resultsThanks}</p>}
            <p className="mt-4 font-semibold">
              {`Here are the ${lineup.length} couples performing at the salsa festival:`}
            </p>
            <ul className="mt-2 space-y-2">
              {lineup.map((n) => (
                <li key={n} className="rounded-xl bg-white/70 px-4 py-3 text-lg font-semibold">
                  🎉 {n}
                </li>
              ))}
            </ul>
            {cfg.resultsNote && <p className="mt-4 whitespace-pre-line">{cfg.resultsNote}</p>}
          </div>
        )}
        {myVote ? (
          <div className="mt-6 rounded-2xl bg-white p-5 shadow-sm">
            <h2 className="font-spartan text-xl font-bold">{lineup ? 'Your vote' : 'Thanks for voting! 💛'}</h2>
            <dl className="mt-3 space-y-3 text-[15px]">
              <div>
                <dt className="font-semibold">Your pick from each video</dt>
                {myVote.videoPicks.map((id, k) => (
                  <dd key={k}>
                    Video {k + 1}: {pairName(cfg, id)}
                  </dd>
                ))}
              </div>
              <div>
                <dt className="font-semibold">Leads</dt>
                <dd>{myVote.leadRank.map((i, r) => `${r + 1}. ${cfg.leads[i]}`).join('   ')}</dd>
              </div>
              <div>
                <dt className="font-semibold">Follows</dt>
                <dd>{myVote.followRank.map((i, r) => `${r + 1}. ${cfg.follows[i]}`).join('   ')}</dd>
              </div>
              <div>
                <dt className="font-semibold">Your favourite</dt>
                <dd>{pairName(cfg, myVote.best)}</dd>
              </div>
            </dl>
            {cfg.open && (
              <button
                onClick={() => {
                  setDraft({ ...myVote });
                  goTo(1);
                }}
                className="mt-5 rounded-full border-2 border-text-dark px-5 py-2 font-semibold"
              >
                Change my vote
              </button>
            )}
          </div>
        ) : (
          !lineup && (
            <div className="mt-6 rounded-2xl bg-white p-5 shadow-sm">Voting isn&apos;t open right now. Check back soon!</div>
          )
        )}
      </>,
    );
  }

  // ── Voting steps ──────────────────────────────────────────────────────────
  const set = (patch: Partial<Draft>) => {
    setError('');
    setDraft((d) => (d ? { ...d, ...patch } : d));
  };

  const pickedCouples = [...new Set(draft.videoPicks.filter((x): x is string => !!x))];

  let body: React.ReactNode = null;
  let canNext = true;

  if (step === 0) {
    body = (
      <>
        {title}
        {cfg.note && (
          <div className="mt-5 whitespace-pre-line rounded-2xl bg-yellow-accent/30 p-5 text-[16px] leading-relaxed">{cfg.note}</div>
        )}
        <div className="mt-5 rounded-2xl bg-white p-5 text-[15px] leading-relaxed shadow-sm">
          <p className="font-semibold">How it works (about 5 minutes)</p>
          <ol className="mt-2 list-decimal space-y-1 pl-5">
            <li>Watch {nVideos} short videos, one at a time. Each one has different partners.</li>
            <li>After each video, pick the couple who&apos;d light up the stage.</li>
            <li>Put the leads and the follows in order of who gave the best performance overall.</li>
            <li>Choose your favourite couple.</li>
          </ol>
          <p className="mt-3 text-text-dark/70">Your vote is anonymous.</p>
        </div>
      </>
    );
  } else if (step <= nVideos) {
    const k = step - 1;
    const v = cfg.videos[k];
    canNext = !!draft.videoPicks[k];
    body = (
      <>
        <h2 className="font-spartan text-2xl font-bold">Video {k + 1}</h2>
        <div className="mt-3">
          <VideoEmbed url={v.url} label={`Video ${k + 1}`} poster={v.still} />
        </div>
        {v.still && (
          <details className="mt-3 rounded-xl bg-white p-3 text-sm" open>
            <summary className="cursor-pointer font-semibold">Who&apos;s who in this video</summary>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={v.still}
              alt={`Couples in video ${k + 1}`}
              className="mt-2 w-full rounded-lg"
              onError={(e) => {
                const box = e.currentTarget.closest('details');
                if (box) box.style.display = 'none';
              }}
            />
          </details>
        )}
        <p className="mt-5 font-semibold">Which couple here would light up the stage?</p>
        <div className="mt-3">
          <ChoiceList
            options={videoPairs(v).map((id) => ({ id, label: pairName(cfg, id) }))}
            value={draft.videoPicks[k]}
            onChange={(id) => {
              const videoPicks = [...draft.videoPicks];
              videoPicks[k] = id;
              set({ videoPicks, best: draft.best && videoPicks.includes(draft.best) ? draft.best : null });
            }}
          />
        </div>
      </>
    );
  } else if (step === LEADS || step === FOLLOWS) {
    const isLeads = step === LEADS;
    const names = isLeads ? cfg.leads : cfg.follows;
    const order = isLeads ? draft.leadRank : draft.followRank;
    canNext = order.length === names.length;
    body = (
      <>
        <h2 className="font-spartan text-2xl font-bold">{isLeads ? 'The leads' : 'The follows'}</h2>
        <p className="mt-2 text-[15px] leading-relaxed">
          {`Thinking across all ${nVideos} videos, tap the ${isLeads ? 'leads' : 'follows'} in order of who gave the best performance overall. Your first tap is 1st.`}
        </p>
        <div className="mt-4">
          <RankPicker
            names={names}
            order={order}
            onChange={(next) => set(isLeads ? { leadRank: next } : { followRank: next })}
          />
        </div>
      </>
    );
  } else {
    canNext = !!draft.best;
    body = (
      <>
        <h2 className="font-spartan text-2xl font-bold">Your favourite</h2>
        <p className="mt-2 text-[15px] leading-relaxed">Of the couples you picked, which one is your favourite?</p>
        <div className="mt-4">
          <ChoiceList
            options={pickedCouples.map((id) => ({ id, label: pairName(cfg, id) }))}
            value={draft.best}
            onChange={(id) => set({ best: id })}
          />
        </div>
      </>
    );
  }

  const submit = async () => {
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/routine-vote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ballot: draft, device: deviceId() }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Something went wrong');
      setMyVote(data.myVote);
      goTo(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Something went wrong');
    } finally {
      setSubmitting(false);
    }
  };

  const isLast = step === BEST;

  return shell(
    <>
      {step > 0 && (
        <div className="mb-5">
          <div className="mb-1 text-sm text-text-dark/60">
            Step {step} of {totalSteps}
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-text-dark/10">
            <div className="h-full rounded-full bg-pink-accent transition-all" style={{ width: `${(step / totalSteps) * 100}%` }} />
          </div>
        </div>
      )}
      {body}
      {error && <p className="mt-4 rounded-lg bg-pink-accent/10 px-3 py-2 text-sm">{error}</p>}

      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-text-dark/10 bg-cloud-dancer/95 px-5 py-3 backdrop-blur">
        <div className="mx-auto flex max-w-[720px] items-center gap-3">
          {step > 0 && (
            <button onClick={() => goTo(step - 1)} className="rounded-full border-2 border-text-dark px-5 py-3 font-semibold">
              Back
            </button>
          )}
          {step === 1 && myVote && (
            <button onClick={() => goTo(null)} className="px-2 py-3 text-sm text-text-dark/60">
              Cancel
            </button>
          )}
          <button
            onClick={() => (isLast ? submit() : goTo(step + 1))}
            disabled={!canNext || submitting}
            className="ml-auto rounded-full bg-pink-accent px-6 py-3 font-semibold text-white disabled:opacity-40"
          >
            {step === 0 ? 'Start' : isLast ? (submitting ? 'Saving…' : 'Submit my vote') : 'Next'}
          </button>
        </div>
      </div>
    </>,
  );
}
