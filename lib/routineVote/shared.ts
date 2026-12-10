// Routine audition vote — shared (client + server) types and maths.
//
// 4 leads x 4 follows dance 4 rotation videos, so every lead dances with every follow once.
// A ballot is filled in one step at a time, so nobody has to jump between videos:
//   1. per video: the best couple in that video
//   2. rank the leads 1–4
//   3. rank the follows 1–4
//   4. overall best couple (one of their per-video picks)
// The suggested lineup is the 3 couples with no dancer in common and the highest combined score.

export const COUPLES_NEEDED = 3;
/** Max different voters from one internet connection (a household may share Wi-Fi). */
export const NETWORK_CAP = 3;

/** Points per ballot. A couple picked as best in its video gets VIDEO_PICK; overall best adds OVERALL_BEST. */
export const WEIGHTS = {
  VIDEO_PICK: 3,
  OVERALL_BEST: 3,
  /** Individual ranking: 1st = 3, 2nd = 2, 3rd = 1, 4th = 0 (for leads and follows alike). */
  RANK: [3, 2, 1, 0],
};

export const DEFAULT_NOTE =
  "Next Saturday we're bringing West Coast Swing to the salsa festival, with space on stage for 3 couples. Imagine you're in that crowd seeing WCS for the first time: which couples would make you sit up and want to try it?\n\nWe have a week of polishing ahead, so picture each couple at their best on the night 💛";

export type RoutineVideo = {
  url: string;
  /** Still image with the couples' names written on it (also used as the video's cover). */
  still?: string;
  /** follows[leadIndex] = followIndex dancing with that lead in this video */
  follows: number[];
};

export type RoutineConfig = {
  title: string;
  /** Shown before voting starts. */
  note: string;
  leads: string[];
  follows: string[];
  videos: RoutineVideo[];
  open: boolean;
  /** Show the chosen lineup to voters (only once you're ready). */
  showResults: boolean;
  /** Bumped by "start fresh" — only votes from the current round count. */
  round: number;
};

export type Ballot = {
  /** videoPicks[k] = pair id picked as best in video k */
  videoPicks: string[];
  /** lead indexes, best first */
  leadRank: number[];
  /** follow indexes, best first */
  followRank: number[];
  /** overall best couple — one of videoPicks */
  best: string;
};

export function defaultConfig(): RoutineConfig {
  return {
    title: 'WCS routine performance',
    note: DEFAULT_NOTE,
    // Audition videos from 10 Dec 2026 (files in public/images/routine).
    leads: ['Michael', 'Tim', 'Justin', 'Liam'],
    follows: ['Penelope', 'Jess', 'Mercia', 'Danica'],
    videos: [
      { file: 'IMG_7459', follows: [0, 1, 2, 3] },
      { file: 'IMG_7460', follows: [2, 0, 3, 1] },
      { file: 'IMG_7461', follows: [3, 2, 1, 0] },
      { file: 'IMG_7462', follows: [1, 3, 0, 2] },
    ].map((v) => ({
      url: `/images/routine/${v.file}.mp4`,
      still: `/images/routine/${v.file}_still.jpeg`,
      follows: v.follows,
    })),
    open: false,
    showResults: false,
    round: 1,
  };
}

export function pairId(lead: number, follow: number): string {
  return `L${lead}-F${follow}`;
}

export function parsePairId(id: string): { lead: number; follow: number } | null {
  const m = /^L(\d)-F(\d)$/.exec(id);
  return m ? { lead: Number(m[1]), follow: Number(m[2]) } : null;
}

export function pairName(cfg: Pick<RoutineConfig, 'leads' | 'follows'>, id: string): string {
  const p = parsePairId(id);
  if (!p) return id;
  // Follow first, matching the names written on the video stills.
  return `${cfg.follows[p.follow] ?? '?'} & ${cfg.leads[p.lead] ?? '?'}`;
}

export function videoPairs(video: RoutineVideo): string[] {
  return video.follows.map((f, lead) => pairId(lead, f));
}

/** Every couple that appears in at least one video, in video order. */
export function allPairs(cfg: RoutineConfig): string[] {
  const out: string[] = [];
  cfg.videos.forEach((v) => videoPairs(v).forEach((id) => !out.includes(id) && out.push(id)));
  return out;
}

function isPermutation(v: unknown, n: number): v is number[] {
  return (
    Array.isArray(v) &&
    v.length === n &&
    v.every((x) => Number.isInteger(x) && x >= 0 && x < n) &&
    new Set(v).size === n
  );
}

export function sanitizeBallot(cfg: RoutineConfig, input: unknown): Ballot | null {
  if (!input || typeof input !== 'object') return null;
  const b = input as Partial<Ballot>;
  if (!Array.isArray(b.videoPicks) || b.videoPicks.length !== cfg.videos.length) return null;
  const okPicks = b.videoPicks.every((id, k) => typeof id === 'string' && videoPairs(cfg.videos[k]).includes(id));
  if (!okPicks) return null;
  if (!isPermutation(b.leadRank, cfg.leads.length) || !isPermutation(b.followRank, cfg.follows.length)) return null;
  if (typeof b.best !== 'string' || !b.videoPicks.includes(b.best)) return null;
  return { videoPicks: [...b.videoPicks], leadRank: [...b.leadRank], followRank: [...b.followRank], best: b.best };
}

export type CoupleTally = { id: string; videoPicks: number; best: number; points: number };
export type DancerTally = { index: number; points: number; avgRank: number };
export type Lineup = { pairs: string[]; points: number };
export type Results = {
  voters: number;
  couples: CoupleTally[];
  leads: DancerTally[];
  follows: DancerTally[];
  lineups: Lineup[];
};

export function computeResults(cfg: RoutineConfig, ballots: Ballot[]): Results {
  const couples = new Map<string, CoupleTally>();
  for (const id of allPairs(cfg)) couples.set(id, { id, videoPicks: 0, best: 0, points: 0 });

  const dancers = (n: number) => Array.from({ length: n }, (_, index) => ({ index, points: 0, rankSum: 0 }));
  const leads = dancers(cfg.leads.length);
  const follows = dancers(cfg.follows.length);

  for (const b of ballots) {
    b.videoPicks.forEach((id) => {
      const c = couples.get(id);
      if (c) {
        c.videoPicks += 1;
        c.points += WEIGHTS.VIDEO_PICK;
      }
    });
    const best = couples.get(b.best);
    if (best) {
      best.best += 1;
      best.points += WEIGHTS.OVERALL_BEST;
    }
    b.leadRank.forEach((li, r) => {
      leads[li].points += WEIGHTS.RANK[r] ?? 0;
      leads[li].rankSum += r + 1;
    });
    b.followRank.forEach((fi, r) => {
      follows[fi].points += WEIGHTS.RANK[r] ?? 0;
      follows[fi].rankSum += r + 1;
    });
  }

  const finish = (list: typeof leads): DancerTally[] =>
    list
      .map((d) => ({ index: d.index, points: d.points, avgRank: ballots.length ? d.rankSum / ballots.length : 0 }))
      .sort((a, b) => b.points - a.points);

  // Combined score of a couple = couple votes + the lead's and the follow's individual ranking points.
  const combined = (id: string) => {
    const p = parsePairId(id)!;
    return (couples.get(id)?.points ?? 0) + leads[p.lead].points + follows[p.follow].points;
  };

  const ids = [...couples.keys()];
  const lineups: Lineup[] = [];
  const pick = (start: number, chosen: string[]) => {
    if (chosen.length === COUPLES_NEEDED) {
      lineups.push({ pairs: [...chosen], points: chosen.reduce((s, id) => s + combined(id), 0) });
      return;
    }
    for (let i = start; i < ids.length; i++) {
      const p = parsePairId(ids[i])!;
      const clash = chosen.some((c) => {
        const q = parsePairId(c)!;
        return q.lead === p.lead || q.follow === p.follow;
      });
      if (!clash) pick(i + 1, [...chosen, ids[i]]);
    }
  };
  pick(0, []);
  lineups.sort((a, b) => b.points - a.points);
  lineups.forEach((l) => l.pairs.sort((a, b) => combined(b) - combined(a)));

  return {
    voters: ballots.length,
    couples: [...couples.values()].sort((a, b) => b.points - a.points),
    leads: finish(leads),
    follows: finish(follows),
    lineups,
  };
}

export function ballotSummary(cfg: RoutineConfig, b: Ballot): string {
  return [
    `Videos: ${b.videoPicks.map((id) => pairName(cfg, id)).join(' | ')}`,
    `Leads: ${b.leadRank.map((i) => cfg.leads[i]).join(' > ')}`,
    `Follows: ${b.followRank.map((i) => cfg.follows[i]).join(' > ')}`,
    `Best: ${pairName(cfg, b.best)}`,
  ].join(' ; ');
}

/** Turn a shared video link into something we can embed. */
export function videoEmbed(url: string): { kind: 'iframe' | 'video' | 'link' | 'none'; src: string } {
  const u = url.trim();
  if (!u) return { kind: 'none', src: '' };
  const yt =
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|shorts\/|embed\/|live\/)|youtu\.be\/)([\w-]{6,})/.exec(u);
  if (yt) return { kind: 'iframe', src: `https://www.youtube.com/embed/${yt[1]}?rel=0&playsinline=1` };
  const drive = /drive\.google\.com\/(?:file\/d\/|open\?id=)([\w-]+)/.exec(u);
  if (drive) return { kind: 'iframe', src: `https://drive.google.com/file/d/${drive[1]}/preview` };
  if (/\.(mp4|mov|webm)(\?|$)/i.test(u)) return { kind: 'video', src: u };
  return { kind: 'link', src: u };
}
