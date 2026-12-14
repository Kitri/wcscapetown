'use client';

import { useCallback, useEffect, useState } from 'react';
import { COUPLES_NEEDED, NETWORK_CAP, Results, RoutineConfig, WEIGHTS, allPairs, pairId, pairName, suggestFormation, videoPairs } from '@/lib/routineVote/shared';

const input = 'w-full rounded-lg border border-text-dark/20 bg-white px-3 py-2';
const card = 'rounded-2xl bg-white p-5 shadow-sm';

function countryName(code: string): string {
  if (code === '??') return 'Unknown';
  try {
    return new Intl.DisplayNames(['en'], { type: 'region' }).of(code) ?? code;
  } catch {
    return code;
  }
}

/** Categorical slots 1–4 (validated: CVD-safe; the legend carries the figures). */
const PIE_COLOURS = ['#257de0', '#f47230', '#00b894', '#f2a600'];

function VideoPie({ title, slices }: { title: string; slices: Array<{ label: string; value: number }> }) {
  const total = slices.reduce((sum, x) => sum + x.value, 0);
  const R = 64;
  const C = 70;
  const sweeps = slices.map((x) => (total ? (x.value / total) * Math.PI * 2 : 0));
  const arcs = slices.map((x, i) => ({
    ...x,
    i,
    start: -Math.PI / 2 + sweeps.slice(0, i).reduce((sum, v) => sum + v, 0),
    sweep: sweeps[i],
  }));
  const point = (a: number) => `${C + R * Math.cos(a)} ${C + R * Math.sin(a)}`;
  return (
    <div className="min-w-0 rounded-xl bg-cloud-dancer p-4">
      <h4 className="font-semibold">{title}</h4>
      <div className="mt-3 flex items-center gap-3 sm:gap-4">
        <svg viewBox="0 0 140 140" className="h-24 w-24 shrink-0 sm:h-32 sm:w-32" role="img" aria-label={`${title} votes per couple`}>
          {total === 0 && <circle cx={C} cy={C} r={R} fill="#e5e3de" />}
          {arcs.map((a) =>
            a.sweep <= 0 ? null : a.sweep >= Math.PI * 2 - 1e-6 ? (
              <circle key={a.i} cx={C} cy={C} r={R} fill={PIE_COLOURS[a.i]}>
                <title>{`${a.label}: ${a.value} (100%)`}</title>
              </circle>
            ) : (
              <path
                key={a.i}
                d={`M ${C} ${C} L ${point(a.start)} A ${R} ${R} 0 ${a.sweep > Math.PI ? 1 : 0} 1 ${point(a.start + a.sweep)} Z`}
                fill={PIE_COLOURS[a.i]}
                stroke="#f0eee9"
                strokeWidth={2}
                strokeLinejoin="round"
              >
                <title>{`${a.label}: ${a.value} (${Math.round((a.value / total) * 100)}%)`}</title>
              </path>
            ),
          )}
        </svg>
        <ul className="min-w-0 flex-1 space-y-1.5 text-sm">
          {slices.map((x, i) => (
            <li key={x.label} className="flex items-center gap-2">
              <span className="h-3 w-3 shrink-0 rounded-sm" style={{ background: PIE_COLOURS[i] }} />
              <span className="min-w-0 flex-1 leading-tight">{x.label}</span>
              <span className="shrink-0 tabular-nums text-text-dark/70">
                {x.value}
                <span className="ml-1 text-xs text-text-dark/50">
                  {total ? `${Math.round((x.value / total) * 100)}%` : ''}
                </span>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

export default function AdminClient({ initialAuthed }: { initialAuthed: boolean }) {
  const [authed, setAuthed] = useState(initialAuthed);
  const [passcode, setPasscode] = useState('');
  const [cfg, setCfg] = useState<RoutineConfig | null>(null);
  const [results, setResults] = useState<Results | null>(null);
  const [busiest, setBusiest] = useState(0);
  const [countries, setCountries] = useState<Record<string, number>>({});
  const [weighted, setWeighted] = useState<number[]>([]);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState('');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (keepEdits: boolean) => {
    const res = await fetch('/api/routine-vote/admin', { cache: 'no-store' });
    if (res.status === 401) return setAuthed(false);
    const data = await res.json();
    if (!res.ok) return setMsg(data.error || 'Load failed');
    if (!keepEdits) setCfg(data.config);
    setResults(data.results);
    setBusiest(data.busiestNetwork);
    setCountries(data.countries ?? {});
    setWeighted(data.weighted ?? []);
  }, []);

  // Load once, then refresh results every 15s without clobbering unsaved edits.
  useEffect(() => {
    if (!authed) return;
    const first = setTimeout(() => load(false), 0);
    const t = setInterval(() => load(true), 15000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [authed, load]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    const res = await fetch('/api/routine-vote/admin', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ passcode }),
    });
    const data = await res.json();
    if (res.ok) setAuthed(true);
    else setMsg(data.error || 'Login failed');
  };

  const update = (fn: (c: RoutineConfig) => RoutineConfig) => {
    setCfg((c) => (c ? fn(structuredClone(c)) : c));
    setDirty(true);
    setMsg('');
  };

  const save = async (next?: RoutineConfig) => {
    const body = next ?? cfg;
    if (!body) return;
    setSaving(true);
    const res = await fetch('/api/routine-vote/admin', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ config: body }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) return setMsg(data.error || 'Save failed');
    setDirty(false);
    setMsg('Saved ✓');
    load(false);
  };

  const reset = async () => {
    if (!confirm('Start fresh? All votes so far will stop counting (they stay in the sheet).')) return;
    await fetch('/api/routine-vote/admin', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'reset' }),
    });
    setMsg('Votes cleared ✓');
    load(true);
  };

  if (!authed) {
    return (
      <main className="mx-auto max-w-sm px-5 py-20">
        <h1 className="font-spartan text-2xl font-bold">Routine vote admin</h1>
        <form onSubmit={login} className="mt-4 space-y-3">
          <input
            type="password"
            value={passcode}
            onChange={(e) => setPasscode(e.target.value)}
            placeholder="Passcode"
            className={input}
            autoFocus
          />
          <button className="w-full rounded-full bg-text-dark py-3 font-semibold text-cloud-dancer">Log in</button>
          {msg && <p className="text-sm text-pink-accent">{msg}</p>}
        </form>
      </main>
    );
  }
  if (!cfg) return <main className="p-10 text-center">Loading…</main>;

  const covered = new Set(allPairs(cfg));
  const clashes = cfg.videos
    .map((v, k) => (new Set(v.follows).size !== v.follows.length ? `Video ${k + 1} has a follow twice` : ''))
    .filter(Boolean);
  const top = results?.lineups.slice(0, 5) ?? [];
  const couple = new Map(results?.couples.map((t) => [t.id, t]) ?? []);
  const maxPts = Math.max(1, ...(results?.couples.map((t) => t.combined) ?? [0]));
  const hasVotes = !!results && results.voters > 0;
  const formation = top[0] ? suggestFormation(top[0].scores) : null;

  return (
    <main className="mx-auto max-w-[900px] space-y-6 px-5 py-8 pb-32">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-spartan text-3xl font-bold">Routine vote admin</h1>
        <a href="/routine-vote" target="_blank" className="text-sm underline">
          Open voting page ↗
        </a>
      </div>

      {/* Status */}
      <section className={`${card} flex flex-wrap items-center gap-4`}>
        <span
          className={`rounded-full px-4 py-2 font-semibold ${cfg.open ? 'bg-green-100 text-green-800' : 'bg-text-dark/10'}`}
        >
          Voting {cfg.open ? 'OPEN' : 'closed'}
        </span>
        <button
          onClick={() => save({ ...cfg, open: !cfg.open })}
          disabled={saving}
          className="rounded-full bg-text-dark px-5 py-2 font-semibold text-cloud-dancer"
        >
          {cfg.open ? 'Close voting' : 'Open voting'}
        </button>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={cfg.showResults}
            onChange={(e) => save({ ...cfg, showResults: e.target.checked })}
          />
          Show the winning couples on the voting page
        </label>
      </section>

      {/* Results */}
      <section className={card}>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="font-spartan text-2xl font-bold">Results</h2>
          <span className="text-sm text-text-dark/60">
            {results?.voters ?? 0} voter{results?.voters === 1 ? '' : 's'}
            {weighted.length > 0 && ` · ${weighted.map((w) => `1 vote ×${w}`).join(', ')}`} · refreshes every 15s
          </span>
        </div>
        <p className="mt-1 text-sm text-text-dark/60">
          Per ballot: best-in-video pick = {WEIGHTS.VIDEO_PICK} pts to that couple, favourite = +
          {WEIGHTS.OVERALL_BEST}; lead and follow rankings give {WEIGHTS.RANK.join('/')} pts to each dancer. A couple&apos;s
          score is its own points plus its lead&apos;s and follow&apos;s. Suggested lineups are the {COUPLES_NEEDED} couples
          with no dancer in common and the highest total.
        </p>
        {!hasVotes ? (
          <p className="mt-4 text-text-dark/60">No votes yet.</p>
        ) : (
          <>
            <h3 className="mt-5 font-semibold">Suggested lineups</h3>
            <ol className="mt-2 space-y-2">
              {top.map((l, i) => (
                <li
                  key={l.pairs.join()}
                  className={`rounded-xl px-4 py-3 ${i === 0 ? 'bg-yellow-accent/40' : 'bg-cloud-dancer'}`}
                >
                  <span className="mr-3 font-bold">{l.points} pts</span>
                  {l.pairs.map((id, j) => `${pairName(cfg, id)} (${l.scores[j]})`).join('  ·  ')}
                </li>
              ))}
            </ol>

            {formation && top[0] && (
              <>
                <h3 className="mt-6 font-semibold">Suggested formation</h3>
                <div className="mt-2 rounded-xl bg-cloud-dancer p-4">
                  <p className="font-semibold">
                    {formation.kind === 'one-front'
                      ? 'One couple in front, two behind'
                      : 'Two couples in front, one in the middle at the back'}
                    {formation.close && <span className="ml-2 text-pink-accent">(close call)</span>}
                  </p>
                  <div className="mx-auto mt-4 max-w-md space-y-3 text-center text-sm">
                    <div className="text-xs uppercase tracking-wide text-text-dark/50">Back</div>
                    <div className="flex justify-center gap-3">
                      {(formation.kind === 'one-front' ? [1, 2] : [2]).map((i) => (
                        <div key={i} className="min-w-[40%] rounded-lg bg-white px-3 py-2 shadow-sm">
                          {pairName(cfg, top[0].pairs[i])}
                        </div>
                      ))}
                    </div>
                    <div className="flex justify-center gap-3">
                      {(formation.kind === 'one-front' ? [0] : [0, 1]).map((i) => (
                        <div key={i} className="min-w-[40%] rounded-lg bg-yellow-accent/50 px-3 py-2 font-semibold shadow-sm">
                          {pairName(cfg, top[0].pairs[i])}
                        </div>
                      ))}
                    </div>
                    <div className="text-xs uppercase tracking-wide text-text-dark/50">Front · audience</div>
                  </div>
                  <p className="mt-4 text-sm text-text-dark/70">
                    {`Couple 1 is ${formation.gaps[0]} pts ahead of couple 2, and couple 2 is ${formation.gaps[1]} pts ahead of couple 3. `}
                    {formation.kind === 'one-front'
                      ? 'The bigger gap is after couple 1, so they stand out: front and centre.'
                      : 'The bigger gap is after couple 2, so couples 1 and 2 are the strong pair: both in front.'}
                    {formation.close && ' The two gaps are close, so either formation is fair: your call.'}
                  </p>
                </div>
              </>
            )}

            <h3 className="mt-6 font-semibold">Best in each video</h3>
            <div className="mt-2 grid gap-3 sm:grid-cols-2">
              {cfg.videos.map((v, k) => (
                <VideoPie
                  key={k}
                  title={`Video ${k + 1}`}
                  slices={videoPairs(v).map((id) => ({
                    label: pairName(cfg, id),
                    value: couple.get(id)?.videoPicks ?? 0,
                  }))}
                />
              ))}
            </div>

            <div className="mt-6 grid gap-4 sm:grid-cols-2">
              {(
                [
                  ['Leads', results!.leads, cfg.leads],
                  ['Follows', results!.follows, cfg.follows],
                ] as const
              ).map(([label, list, names]) => (
                <div key={label}>
                  <h3 className="font-semibold">{label}</h3>
                  <p className="text-xs text-text-dark/60">★ = times ranked best · ranking points · average rank</p>
                  <ol className="mt-2 space-y-1 text-sm">
                    {list.map((d) => (
                      <li key={d.index} className="rounded-lg bg-cloud-dancer px-3 py-2">
                        <div className="flex justify-between">
                          <span>
                            <span className="font-medium">{names[d.index]}</span>
                            <span className="ml-2 text-xs text-text-dark/60" title="Times ranked best">
                              {`${d.rankCounts[0] ?? 0}★`}
                            </span>
                          </span>
                          <span className="text-text-dark/60">
                            {`${d.points} pts · avg rank ${d.avgRank.toFixed(1)}`}
                          </span>
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
            </div>

            <h3 className="mt-6 font-semibold">Couples</h3>
            <p className="text-xs text-text-dark/60">Full couple score (couple votes + both dancers&apos; ranking points) · best-in-video picks · favourite votes</p>
            <div className="mt-2 overflow-x-auto">
              <table className="w-full text-center text-sm">
                <thead>
                  <tr>
                    <th className="p-2" />
                    {cfg.follows.map((f) => (
                      <th key={f} className="p-2">{f}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {cfg.leads.map((l, li) => (
                    <tr key={l}>
                      <th className="p-2 text-left">{l}</th>
                      {cfg.follows.map((_, fi) => {
                        const t = couple.get(pairId(li, fi));
                        return (
                          <td
                            key={fi}
                            className="p-2"
                            style={{ background: t ? `rgba(219,64,156,${(t.combined / maxPts) * 0.45})` : undefined }}
                          >
                            {t ? (
                              <>
                                <strong>{t.combined}</strong>
                                <span className="block text-xs text-text-dark/60">
                                  {t.videoPicks}× · {t.best}★
                                </span>
                              </>
                            ) : (
                              '–'
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
        {hasVotes && (
          <p className="mt-4 text-sm">
            <span className="font-semibold">Voting from: </span>
            {Object.entries(countries)
              .sort((a, b) => b[1] - a[1])
              .map(([code, n]) => `${countryName(code)} ${n}`)
              .join(' · ')}
          </p>
        )}
        {busiest > 1 && (
          <p className="mt-4 text-xs text-text-dark/60">
            Most votes from one internet connection: {busiest} (limit {NETWORK_CAP}). Usually people sharing home Wi-Fi.
          </p>
        )}
        <button onClick={reset} className="mt-4 text-sm text-pink-accent underline">
          Clear votes and start fresh (e.g. after testing)
        </button>
      </section>

      {/* Setup */}
      <section className={`${card} space-y-5`}>
        <h2 className="font-spartan text-2xl font-bold">Setup</h2>
        <label className="block">
          <span className="text-sm font-semibold">Page title</span>
          <input className={input} value={cfg.title} onChange={(e) => update((c) => ({ ...c, title: e.target.value }))} />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Note shown before voting</span>
          <textarea
            rows={4}
            className={input}
            value={cfg.note}
            onChange={(e) => update((c) => ({ ...c, note: e.target.value }))}
          />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Results: thank-you message (above the couples)</span>
          <textarea
            rows={3}
            className={input}
            value={cfg.resultsThanks}
            onChange={(e) => update((c) => ({ ...c, resultsThanks: e.target.value }))}
          />
        </label>
        <label className="block">
          <span className="text-sm font-semibold">Results: message below the couples</span>
          <textarea
            rows={4}
            className={input}
            value={cfg.resultsNote}
            onChange={(e) => update((c) => ({ ...c, resultsNote: e.target.value }))}
          />
        </label>
        <p className="rounded-lg bg-yellow-accent/30 px-3 py-2 text-sm">
          Set who danced with whom before you open voting. Changing it afterwards makes votes for couples that no longer
          exist stop counting.
        </p>
        <div className="grid gap-4 sm:grid-cols-2">
          {(['leads', 'follows'] as const).map((role) => (
            <div key={role}>
              <span className="text-sm font-semibold capitalize">{role}</span>
              <div className="mt-1 space-y-2">
                {cfg[role].map((name, i) => (
                  <input
                    key={i}
                    className={input}
                    value={name}
                    onChange={(e) =>
                      update((c) => {
                        c[role][i] = e.target.value;
                        return c;
                      })
                    }
                  />
                ))}
              </div>
            </div>
          ))}
        </div>

        {cfg.videos.map((v, k) => (
          <div key={k} className="rounded-xl bg-cloud-dancer p-4">
            <h3 className="font-spartan text-lg font-bold">Video {k + 1}</h3>
            <input
              className={`${input} mt-2`}
              placeholder="Video: /images/routine/….mp4, YouTube or Google Drive link"
              value={v.url}
              onChange={(e) =>
                update((c) => {
                  c.videos[k].url = e.target.value;
                  return c;
                })
              }
            />
            <input
              className={`${input} mt-2`}
              placeholder="Still image with names (optional)"
              value={v.still ?? ''}
              onChange={(e) =>
                update((c) => {
                  c.videos[k].still = e.target.value;
                  return c;
                })
              }
            />
            <div className="mt-3 grid gap-2 sm:grid-cols-2">
              {cfg.leads.map((lead, li) => (
                <label key={li} className="flex items-center gap-2 text-sm">
                  <span className="w-28 truncate font-medium">{lead} &amp;</span>
                  <select
                    className={input}
                    value={v.follows[li]}
                    onChange={(e) =>
                      update((c) => {
                        c.videos[k].follows[li] = Number(e.target.value);
                        return c;
                      })
                    }
                  >
                    {cfg.follows.map((f, fi) => (
                      <option key={fi} value={fi}>
                        {f}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </div>
        ))}
        {clashes.map((c) => (
          <p key={c} className="text-sm text-pink-accent">⚠ {c}</p>
        ))}
        {covered.size < 16 && (
          <p className="text-sm text-pink-accent">⚠ Only {covered.size} of the 16 possible couples appear in the videos.</p>
        )}
      </section>

      {(dirty || msg) && (
        <div className="fixed inset-x-0 bottom-0 border-t border-text-dark/10 bg-cloud-dancer/95 px-5 py-3 backdrop-blur">
          <div className="mx-auto flex max-w-[900px] items-center justify-between gap-3">
            <span className="text-sm">{dirty ? 'Unsaved changes' : msg}</span>
            {dirty && (
              <button
                onClick={() => save()}
                disabled={saving}
                className="rounded-full bg-pink-accent px-6 py-3 font-semibold text-white"
              >
                {saving ? 'Saving…' : 'Save setup'}
              </button>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
