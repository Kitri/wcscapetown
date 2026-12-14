import { createHash, randomUUID } from "crypto";
import { cookies, headers } from "next/headers";
import { appendToSheet, ensureSheetTab, getSheetValues, updateSheetValues } from "@/lib/googleSheets";
import { requireEnv } from "@/lib/server/env";
import { Ballot, RoutineConfig, defaultConfig, sanitizeBallot } from "@/lib/routineVote/shared";

// Stored in the "Routine Vote" spreadsheet (must be shared with the service account as Editor), two tabs:
//   "Routine Vote Config"  A2 holds the config as JSON (edited from /routine-vote/admin)
//   "Routine Vote"         one row per submission; a voter's latest row in the current round counts
function getSheetId(): string {
  return requireEnv("SHEET_ID_ROUTINE_VOTE");
}
const CONFIG_TAB = "Routine Vote Config";
const VOTES_TAB = "Routine Vote";
const VOTE_HEADERS = ["Timestamp", "Round", "Voter", "Device", "Network", "Ballot (JSON)", "Ballot (names)", "Country"];

export const VOTER_COOKIE = "rv_voter";
const ADMIN_COOKIE = "rv_admin";

let tabsReady = false;
async function ensureTabs() {
  if (tabsReady) return;
  await ensureSheetTab(getSheetId(), CONFIG_TAB, ["Config (JSON) — edit from /routine-vote/admin"]);
  await ensureSheetTab(getSheetId(), VOTES_TAB, VOTE_HEADERS);
  // Headers for columns added after the tab was made. Note is free text; Weight multiplies that vote
  // (blank = 1, e.g. 2 for the head judge).
  await updateSheetValues(getSheetId(), `'${VOTES_TAB}'!H1:J1`, [["Country", "Note", "Weight"]]);
  tabsReady = true;
}

export async function loadConfig(): Promise<RoutineConfig> {
  await ensureTabs();
  const rows = await getSheetValues(getSheetId(), `'${CONFIG_TAB}'!A2`);
  const raw = rows[0]?.[0];
  if (!raw) return defaultConfig();
  try {
    return { ...defaultConfig(), ...(JSON.parse(raw) as Partial<RoutineConfig>) };
  } catch {
    return defaultConfig();
  }
}

export async function saveConfig(cfg: RoutineConfig): Promise<void> {
  await ensureTabs();
  await updateSheetValues(getSheetId(), `'${CONFIG_TAB}'!A2`, [[JSON.stringify(cfg)]]);
}

export type StoredVote = {
  voter: string;
  device: string;
  network: string;
  country: string;
  /** from the sheet's Weight column; 1 unless set */
  weight: number;
  ballot: Ballot;
  at: string;
};

function parseWeight(cell: string | undefined): number {
  const w = Number(String(cell ?? "").replace(",", ".").trim());
  return Number.isFinite(w) && w > 0 && w <= 10 ? w : 1;
}

/** Latest vote per voter in the given round. */
export async function loadVotes(cfg: RoutineConfig): Promise<StoredVote[]> {
  await ensureTabs();
  const rows = await getSheetValues(getSheetId(), `'${VOTES_TAB}'!A:J`);
  const latest = new Map<string, StoredVote>();
  rows.slice(1).forEach((r) => {
    if (Number(r[1]) !== cfg.round) return;
    let parsed: unknown = null;
    try {
      parsed = JSON.parse(String(r[5] ?? ""));
    } catch {
      return;
    }
    const ballot = sanitizeBallot(cfg, parsed);
    if (!ballot) return;
    const v = {
      at: r[0] ?? "",
      voter: r[2] ?? "",
      device: r[3] ?? "",
      network: r[4] ?? "",
      country: r[7] ?? "",
      weight: parseWeight(r[9]),
      ballot,
    };
    // Same browser cookie OR same device id = same person; keep only their latest.
    for (const [k, old] of latest) {
      if ((v.voter && old.voter === v.voter) || (v.device && old.device === v.device)) latest.delete(k);
    }
    latest.set(v.voter || v.device, v);
  });
  return [...latest.values()];
}

export async function appendVote(cfg: RoutineConfig, v: Omit<StoredVote, "at" | "weight">, names: string): Promise<void> {
  await ensureTabs();
  await appendToSheet(getSheetId(), `'${VOTES_TAB}'!A:H`, [
    [new Date().toISOString(), cfg.round, v.voter, v.device, v.network, JSON.stringify(v.ballot), names, v.country],
  ]);
}

/** Anonymous voter id from a long-lived cookie (created if missing). */
export async function voterId(): Promise<{ id: string; isNew: boolean }> {
  const jar = await cookies();
  const existing = jar.get(VOTER_COOKIE)?.value;
  if (existing && /^[\w-]{8,64}$/.test(existing)) return { id: existing, isNew: false };
  return { id: randomUUID(), isNew: true };
}

/** Two-letter country code from Vercel's IP lookup (empty when running locally). */
export async function countryCode(): Promise<string> {
  const h = await headers();
  const c = (h.get("x-vercel-ip-country") ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(c) ? c : "";
}

/** Short one-way hash of the network address — only used to spot obvious ballot stuffing. */
export async function networkHash(): Promise<string> {
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || h.get("x-real-ip") || "";
  return ip ? createHash("sha256").update(`routine-vote:${ip}`).digest("hex").slice(0, 8) : "";
}

// ── Admin auth ────────────────────────────────────────────────────────────
function adminPasscode(): string {
  return process.env.ROUTINE_VOTE_PASSCODE ?? process.env.PRO_PRIVATES_PASSCODE ?? "";
}
function adminToken(passcode: string): string {
  return createHash("sha256").update(`routine-vote:admin:${passcode}`).digest("hex");
}
export function tokenForAdminPasscode(passcode: string): string | null {
  const real = adminPasscode();
  return real && passcode === real ? adminToken(real) : null;
}
export async function isAdmin(): Promise<boolean> {
  const real = adminPasscode();
  if (!real) return false;
  const jar = await cookies();
  return jar.get(ADMIN_COOKIE)?.value === adminToken(real);
}
export const ROUTINE_VOTE_ADMIN_COOKIE = ADMIN_COOKIE;
