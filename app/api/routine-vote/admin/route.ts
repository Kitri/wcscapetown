import { NextResponse } from "next/server";
import {
  ROUTINE_VOTE_ADMIN_COOKIE,
  isAdmin,
  loadConfig,
  loadVotes,
  saveConfig,
  tokenForAdminPasscode,
} from "@/lib/server/routineVote";
import { RoutineConfig, computeResults } from "@/lib/routineVote/shared";

export const dynamic = "force-dynamic";

const unauthorised = () => NextResponse.json({ error: "Not logged in" }, { status: 401 });

/** Log in with the passcode. */
export async function POST(request: Request) {
  let passcode = "";
  try {
    passcode = String(((await request.json()) as { passcode?: string }).passcode ?? "").trim();
  } catch {
    return NextResponse.json({ ok: false }, { status: 400 });
  }
  const token = passcode ? tokenForAdminPasscode(passcode) : null;
  if (!token) return NextResponse.json({ ok: false, error: "That passcode isn't right." }, { status: 401 });
  const res = NextResponse.json({ ok: true });
  res.cookies.set({
    name: ROUTINE_VOTE_ADMIN_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 30,
    path: "/",
  });
  return res;
}

/** Config + live results. */
export async function GET() {
  if (!(await isAdmin())) return unauthorised();
  try {
    const cfg = await loadConfig();
    const votes = await loadVotes(cfg);
    const results = computeResults(
      cfg,
      votes.map((v) => v.ballot),
      votes.map((v) => v.weight),
    );
    const weighted = votes.filter((v) => v.weight !== 1).map((v) => v.weight);
    const networks = new Map<string, number>();
    votes.forEach((v) => v.network && networks.set(v.network, (networks.get(v.network) ?? 0) + 1));
    const countries: Record<string, number> = {};
    votes.forEach((v) => {
      const c = v.country || "??";
      countries[c] = (countries[c] ?? 0) + 1;
    });
    return NextResponse.json({
      config: cfg,
      results,
      countries,
      weighted,
      busiestNetwork: Math.max(0, ...networks.values()),
    });
  } catch (error) {
    console.error("Routine vote admin GET error:", error);
    return NextResponse.json({ error: "Couldn't load results." }, { status: 500 });
  }
}

function cleanConfig(input: unknown, current: RoutineConfig): RoutineConfig | null {
  if (!input || typeof input !== "object") return null;
  const c = input as Partial<RoutineConfig>;
  const names = (v: unknown) =>
    Array.isArray(v) && v.length === 4 ? v.map((s) => String(s ?? "").trim().slice(0, 40) || "?") : null;
  const leads = names(c.leads);
  const follows = names(c.follows);
  if (!leads || !follows || !Array.isArray(c.videos) || c.videos.length < 1 || c.videos.length > 8) return null;
  const videos = c.videos.map((v) => ({
    url: String(v?.url ?? "").trim().slice(0, 500),
    still: String(v?.still ?? "").trim().slice(0, 500),
    follows: Array.isArray(v?.follows) && v.follows.length === 4
      ? v.follows.map((f) => (Number.isInteger(f) && f >= 0 && f < 4 ? f : 0))
      : [0, 1, 2, 3],
  }));
  return {
    title: String(c.title ?? current.title).trim().slice(0, 80) || current.title,
    note: String(c.note ?? current.note).trim().slice(0, 600),
    resultsThanks: String(c.resultsThanks ?? current.resultsThanks).trim().slice(0, 600),
    resultsNote: String(c.resultsNote ?? current.resultsNote).trim().slice(0, 800),
    leads,
    follows,
    videos,
    open: Boolean(c.open),
    showResults: Boolean(c.showResults),
    round: current.round,
  };
}

/** Save config, or { action: "reset" } to start a fresh round of votes. */
export async function PUT(request: Request) {
  if (!(await isAdmin())) return unauthorised();
  let body: { config?: unknown; action?: string };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }
  try {
    const current = await loadConfig();
    if (body.action === "reset") {
      await saveConfig({ ...current, round: current.round + 1 });
      return NextResponse.json({ ok: true });
    }
    const next = cleanConfig(body.config, current);
    if (!next) return NextResponse.json({ error: "Config looks incomplete." }, { status: 400 });
    await saveConfig(next);
    return NextResponse.json({ ok: true });
  } catch (error) {
    console.error("Routine vote admin PUT error:", error);
    return NextResponse.json({ error: "Couldn't save." }, { status: 500 });
  }
}
