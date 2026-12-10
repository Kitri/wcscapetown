import { Ballot, allPairs, computeResults, defaultConfig, pairName, sanitizeBallot, videoEmbed } from '../lib/routineVote/shared';

// Test rotation: video k pairs lead i with follow (i + k) % 4.
const cfg = {
  ...defaultConfig(),
  videos: [0, 1, 2, 3].map((k) => ({ url: '', follows: [0, 1, 2, 3].map((i) => (i + k) % 4) })),
};
const ballot = (over: Partial<Ballot> = {}): Ballot => ({
  videoPicks: ['L0-F0', 'L0-F1', 'L0-F2', 'L0-F3'],
  leadRank: [0, 1, 2, 3],
  followRank: [0, 1, 2, 3],
  best: 'L0-F0',
  ...over,
});

describe('routine vote', () => {
  it('audition rotation covers all 16 couples, 4 per video', () => {
    const real = defaultConfig();
    expect(allPairs(real)).toHaveLength(16);
    real.videos.forEach((v) => expect(new Set(v.follows).size).toBe(4));
    expect(pairName(real, 'L0-F0')).toBe('Penelope & Michael');
    expect(pairName(real, 'L1-F3')).toBe('Danica & Tim'); // video 4 still
  });

  it('validates ballots', () => {
    expect(sanitizeBallot(cfg, ballot())).toEqual(ballot());
    expect(sanitizeBallot(cfg, ballot({ videoPicks: ['L0-F1', 'L0-F1', 'L0-F2', 'L0-F3'] }))).toBeNull(); // L0-F1 isn't in video 1
    expect(sanitizeBallot(cfg, ballot({ leadRank: [0, 0, 1, 2] }))).toBeNull();
    expect(sanitizeBallot(cfg, ballot({ followRank: [0, 1, 2] }))).toBeNull();
    expect(sanitizeBallot(cfg, ballot({ best: 'L1-F1' }))).toBeNull(); // not one of their picks
    expect(sanitizeBallot(cfg, null)).toBeNull();
  });

  it('suggests a lineup with no shared dancer', () => {
    const ballots = [
      ballot({ videoPicks: ['L0-F0', 'L1-F2', 'L2-F0', 'L3-F2'], best: 'L0-F0', leadRank: [0, 1, 2, 3], followRank: [0, 2, 1, 3] }),
      ballot({ videoPicks: ['L0-F0', 'L1-F2', 'L1-F3', 'L2-F1'], best: 'L1-F2', leadRank: [1, 0, 2, 3], followRank: [2, 0, 1, 3] }),
    ];
    const r = computeResults(cfg, ballots);
    expect(r.voters).toBe(2);
    const best = r.lineups[0].pairs;
    expect(best).toHaveLength(3);
    expect(new Set(best.map((p) => p[1])).size).toBe(3);
    expect(new Set(best.map((p) => p[4])).size).toBe(3);
    expect(best).toContain('L0-F0');
    expect(best).toContain('L1-F2');
    expect(r.leads[0].index === 0 || r.leads[0].index === 1).toBe(true);
    expect(r.couples.find((c) => c.id === 'L0-F0')).toMatchObject({ videoPicks: 2, best: 1 });
  });

  it('embeds youtube and drive links', () => {
    expect(videoEmbed('https://youtu.be/abcDEF12345').src).toContain('/embed/abcDEF12345');
    expect(videoEmbed('https://drive.google.com/file/d/1AbC_d/view?usp=sharing').src).toBe(
      'https://drive.google.com/file/d/1AbC_d/preview',
    );
    expect(videoEmbed('').kind).toBe('none');
  });
});
