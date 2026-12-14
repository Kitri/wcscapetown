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

/** Points per ballot. A couple picked as best in its video gets VIDEO_PICK; overall best adds OVERALL_BEST.
 *  Both are 6 for the couple: 3 for each dancer. */
export const WEIGHTS = {
  VIDEO_PICK: 6,
  OVERALL_BEST: 6,
  /** Individual ranking: 1st = 3, 2nd = 2, 3rd = 1, 4th = 0 (for leads and follows alike). */
  RANK: [3, 2, 1, 0],
};

export const DEFAULT_NOTE =
  "Next Saturday we're bringing West Coast Swing to the salsa festival, with space on stage for 3 couples. Imagine you're in that crowd seeing WCS for the first time: which couples would make you sit up and want to try it?\n\nWe have a week of polishing ahead, so picture each couple at their best on the night 💛";

export const DEFAULT_RESULTS_THANKS =
  "A huge thank you to every dancer who put in the time and effort to learn this choreography. You've all done an amazing job 💛";

export const DEFAULT_RESULTS_NOTE =
  "Join us at the social on Friday 18 December, where these couples and everyone else who learnt the routine will perform it. We can't wait to see you there!\n\nAnd come support us at the salsa festival on Saturday 19 December. DM Mercia for details.";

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
  /** Shown above the performing couples once results are public. */
  resultsThanks: string;
  /** Shown below the performing couples once results are public. */
  resultsNote: string;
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
    resultsThanks: DEFAULT_RESULTS_THANKS,
    resultsNote: DEFAULT_RESULTS_NOTE,
    // Audition videos from 10 Dec 2026. The video files were removed after the vote; the pairings stay
    // so saved votes still line up with the couples.
    leads: ['Michael', 'Tim', 'Justin', 'Liam'],
    follows: ['Penelope', 'Jess', 'Mercia', 'Danica'],
    videos: [
      [0, 1, 2, 3],
      [2, 0, 3, 1],
      [3, 2, 1, 0],
      [1, 3, 0, 2],
    ].map((follows) => ({ url: '', follows })),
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

export type CoupleTally = {
  id: string;
  videoPicks: number;
  best: number;
  /** points from couple votes only */
  points: number;
  /** points + the lead's and the follow's ranking points: the couple's full score */
  combined: number;
};
export type DancerTally = {
  index: number;
  points: number;
  avgRank: number;
  /** rankCounts[r] = how many voters put this dancer in place r + 1 */
  rankCounts: number[];
  /** how many times a couple with this dancer was picked as best in its video */
  videoPicks: number;
};
/** pairs sorted strongest first; scores[i] is pairs[i]'s combined score */
export type Lineup = { pairs: string[]; points: number; scores: number[] };
export type Results = {
  voters: number;
  /** sum of all vote weights (= voters when nobody is weighted) */
  totalWeight: number;
  couples: CoupleTally[];
  leads: DancerTally[];
  follows: DancerTally[];
  lineups: Lineup[];
};

/** weights[i] multiplies ballots[i] (default 1), e.g. 2 for the head judge. */
export function computeResults(cfg: RoutineConfig, ballots: Ballot[], weights: number[] = []): Results {
  const couples = new Map<string, CoupleTally>();
  for (const id of allPairs(cfg)) couples.set(id, { id, videoPicks: 0, best: 0, points: 0, combined: 0 });

  const dancers = (n: number) =>
    Array.from({ length: n }, (_, index) => ({
      index,
      points: 0,
      rankSum: 0,
      rankCounts: Array.from({ length: n }, () => 0),
      videoPicks: 0,
    }));
  const leads = dancers(cfg.leads.length);
  const follows = dancers(cfg.follows.length);

  let totalWeight = 0;
  ballots.forEach((b, i) => {
    const w = weights[i] ?? 1;
    totalWeight += w;
    b.videoPicks.forEach((id) => {
      const c = couples.get(id);
      if (c) {
        c.videoPicks += w;
        c.points += WEIGHTS.VIDEO_PICK * w;
      }
      const p = parsePairId(id);
      if (p) {
        if (leads[p.lead]) leads[p.lead].videoPicks += w;
        if (follows[p.follow]) follows[p.follow].videoPicks += w;
      }
    });
    const best = couples.get(b.best);
    if (best) {
      best.best += w;
      best.points += WEIGHTS.OVERALL_BEST * w;
    }
    b.leadRank.forEach((li, r) => {
      leads[li].points += (WEIGHTS.RANK[r] ?? 0) * w;
      leads[li].rankSum += (r + 1) * w;
      leads[li].rankCounts[r] += w;
    });
    b.followRank.forEach((fi, r) => {
      follows[fi].points += (WEIGHTS.RANK[r] ?? 0) * w;
      follows[fi].rankSum += (r + 1) * w;
      follows[fi].rankCounts[r] += w;
    });
  });

  const finish = (list: typeof leads): DancerTally[] =>
    list
      .map((d) => ({
        index: d.index,
        points: d.points,
        avgRank: totalWeight ? d.rankSum / totalWeight : 0,
        rankCounts: d.rankCounts,
        videoPicks: d.videoPicks,
      }))
      .sort((a, b) => b.points - a.points);

  // Combined score of a couple = couple votes + the lead's and the follow's individual ranking points.
  const combined = (id: string) => {
    const p = parsePairId(id)!;
    return (couples.get(id)?.points ?? 0) + leads[p.lead].points + follows[p.follow].points;
  };

  couples.forEach((c) => {
    c.combined = combined(c.id);
  });

  const ids = [...couples.keys()];
  const lineups: Lineup[] = [];
  const pick = (start: number, chosen: string[]) => {
    if (chosen.length === COUPLES_NEEDED) {
      lineups.push({ pairs: [...chosen], points: chosen.reduce((s, id) => s + combined(id), 0), scores: [] });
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
  lineups.forEach((l) => {
    l.pairs.sort((a, b) => combined(b) - combined(a));
    l.scores = l.pairs.map(combined);
  });

  return {
    voters: ballots.length,
    totalWeight,
    couples: [...couples.values()].sort((a, b) => b.combined - a.combined),
    leads: finish(leads),
    follows: finish(follows),
    lineups,
  };
}

export type Formation = {
  /** "one-front": couple 1 front centre, couples 2 and 3 behind.
   *  "two-front": couples 1 and 2 in front, couple 3 in the middle at the back. */
  kind: 'one-front' | 'two-front';
  /** gap between couple 1 and 2, and between couple 2 and 3 (points) */
  gaps: [number, number];
  /** the gaps are within CLOSE_CALL of the top score of each other: a judgement call */
  close: boolean;
};

/** Gaps that differ by less than this share of the top couple's score count as a close call. */
export const CLOSE_CALL = 0.05;

/**
 * Formation for the night, from the 3 chosen couples' scores (strongest first).
 * A bigger gap after couple 1 means one couple stands out: put them front and centre.
 * A bigger gap after couple 2 means two strong couples: put them both in front.
 */
export function suggestFormation(scores: number[]): Formation | null {
  if (scores.length < 3) return null;
  const g1 = scores[0] - scores[1];
  const g2 = scores[1] - scores[2];
  return {
    kind: g1 > g2 ? 'one-front' : 'two-front',
    gaps: [g1, g2],
    close: Math.abs(g1 - g2) <= Math.max(1, scores[0] * CLOSE_CALL),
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
