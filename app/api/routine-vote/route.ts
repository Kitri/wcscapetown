import { NextResponse } from "next/server";
import {
  VOTER_COOKIE,
  appendVote,
  countryCode,
  loadConfig,
  loadVotes,
  networkHash,
  voterId,
} from "@/lib/server/routineVote";
import { NETWORK_CAP, ballotSummary, computeResults, pairName, sanitizeBallot } from "@/lib/routineVote/shared";

export const dynamic = "force-dynamic";

function cleanDevice(v: unknown): string {
  return typeof v === "string" && /^[\w-]{8,64}$/.test(v) ? v : "";
}

function withVoterCookie(res: NextResponse, id: string, isNew: boolean) {
  if (isNew) {
    res.cookies.set({
      name: VOTER_COOKIE,
      value: id,
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 24 * 7, // 1 week
      path: "/",
    });
  }
  return res;
}

export async function GET(request: Request) {
  try {
    const device = cleanDevice(new URL(request.url).searchParams.get("device"));
    const [cfg, me] = await Promise.all([loadConfig(), voterId()]);
    const votes = await loadVotes(cfg);
    const mine = votes.find((v) => v.voter === me.id || (device && v.device === device));
    let lineup: string[] | null = null;
    if (cfg.showResults) {
      const best = computeResults(
        cfg,
        votes.map((v) => v.ballot),
        votes.map((v) => v.weight),
      ).lineups[0];
      lineup = best ? best.pairs.map((id) => pairName(cfg, id)) : null;
    }
    const { round: _round, ...publicCfg } = cfg;
    void _round;
    return withVoterCookie(
      NextResponse.json({ config: publicCfg, myVote: mine?.ballot ?? null, lineup }),
      me.id,
      me.isNew,
    );
  } catch (error) {
    console.error("Routine vote GET error:", error);
    return NextResponse.json({ error: "Couldn't load the vote. Please try again." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  let body: { ballot?: unknown; device?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  try {
    const [cfg, me, network, country] = await Promise.all([loadConfig(), voterId(), networkHash(), countryCode()]);
    if (!cfg.open) {
      return NextResponse.json({ error: "Voting is closed." }, { status: 403 });
    }
    const ballot = sanitizeBallot(cfg, body.ballot);
    if (!ballot) {
      return NextResponse.json({ error: "Your vote looks incomplete. Please go back and check each step." }, { status: 400 });
    }
    const device = cleanDevice(body.device);
    const votes = await loadVotes(cfg);
    const alreadyVoted = votes.some((v) => v.voter === me.id || (device && v.device === device));
    if (!alreadyVoted && network && votes.filter((v) => v.network === network).length >= NETWORK_CAP) {
      return NextResponse.json(
        {
          error:
            "A few votes have already come from this internet connection. If you're sharing Wi-Fi with other dancers, switch to mobile data and try again.",
        },
        { status: 429 },
      );
    }
    await appendVote(
      cfg,
      { voter: me.id, device, network, country, ballot },
      ballotSummary(cfg, ballot),
    );
    return withVoterCookie(NextResponse.json({ ok: true, myVote: ballot }), me.id, me.isNew);
  } catch (error) {
    console.error("Routine vote POST error:", error);
    return NextResponse.json({ error: "Couldn't save your vote. Please try again." }, { status: 500 });
  }
}
