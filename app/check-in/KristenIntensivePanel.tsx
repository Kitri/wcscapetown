"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  IntensiveAttendee,
  IntensiveList,
  IntensiveMember,
  KRISTEN_INTENSIVE_CHECKIN_EVENT as EVENT,
  KRISTEN_INTENSIVE_DATE_ISO as DATE,
} from "@/lib/kristenIntensiveCheckin";

const API = "/api/check-in/kristen-intensive";
const input = "px-4 py-3 rounded-xl border-2 border-text-dark/20 bg-white";

async function send<T>(url: string, body?: unknown): Promise<T> {
  const res = await fetch(
    url,
    body
      ? {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }
      : { cache: "no-store" }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

const button = "px-4 py-3 rounded-xl border-2 font-semibold disabled:opacity-50";
const primary = `${button} border-purple-accent bg-purple-accent text-white`;
const secondary = `${button} border-text-dark/20 bg-white text-text-dark`;

export default function KristenIntensivePanel() {
  const [list, setList] = useState<IntensiveList | null>(null);
  const [matches, setMatches] = useState<IntensiveMember[]>([]);
  const [newFirst, setNewFirst] = useState("");
  const [newSurname, setNewSurname] = useState("");
  const [newRole, setNewRole] = useState("I don't know");
  const [newLevel, setNewLevel] = useState("first timer");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setList(await send<IntensiveList>(API));
  }, []);

  const run = useCallback(
    async (action: () => Promise<unknown>) => {
      setBusy(true);
      setError(null);
      try {
        await action();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong");
      }
      // Always re-read, so the list matches the sheet even after a failure.
      await load().catch(() => setError("Could not load sign-ups. Press Refresh."));
      setBusy(false);
    },
    [load]
  );

  useEffect(() => {
    send<IntensiveList>(API)
      .then(setList)
      .catch(() => setError("Could not load sign-ups. Press Refresh."));
  }, []);

  // Members to offer as walk-ins (the member search needs 3 letters).
  useEffect(() => {
    const q = search.trim();
    if (q.length < 3) return;
    let stale = false;
    const timer = window.setTimeout(() => {
      send<{ results: IntensiveMember[] }>(`/api/check-in/members?q=${encodeURIComponent(q)}`)
        .then((data) => !stale && setMatches(data.results))
        .catch(() => !stale && setError("Member search failed. Try again."));
    }, 300);
    return () => {
      stale = true;
      window.clearTimeout(timer);
    };
  }, [search]);

  const checkIn = (a: IntensiveAttendee, memberId: number, paidVia = "") =>
    send(API, { row: a.row, orderId: a.orderId, member_id: memberId, paid_via: paidVia });

  const addMember = (a: IntensiveAttendee) =>
    send("/api/check-in/members", {
      firstName: a.firstName,
      surname: a.surname,
      role: a.role === "Lead" || a.role === "Follow" ? a.role : "I don't know",
      level: a.level === "level2" ? "2" : a.level === "level1" ? "1" : "first timer",
      date: DATE,
      event: EVENT,
    });

  const walkIn = (memberId: number, paidVia: string) =>
    send(API, { walkIn: true, member_id: memberId, paid_via: paidVia });

  const addWalkIn = (paidVia: string) =>
    run(async () => {
      if (!newFirst.trim() || !newSurname.trim()) throw new Error("Enter first name and surname");
      const { member } = await send<{ member: IntensiveMember }>("/api/check-in/members", {
        firstName: newFirst,
        surname: newSurname,
        role: newRole,
        level: newLevel,
        date: DATE,
        event: EVENT,
      });
      // Clear the form first, so a failed check-in is retried from the search, not re-added.
      setSearch(member.full_name);
      setNewFirst("");
      setNewSurname("");
      await walkIn(member.member_id, paidVia);
    });

  const undo = (name: string, ids: number[]) => {
    const reason = window.prompt(`Undo check-in for ${name}? Reason:`)?.trim();
    if (!reason || ids.length === 0) return;
    void run(async () => {
      // With several possible members, only one of them has the check-in row.
      let lastError: unknown;
      for (const member_id of ids) {
        try {
          await send("/api/check-in/revert", { member_id, date: DATE, event: EVENT, revert_reason: reason });
          return;
        } catch (e) {
          lastError = e;
        }
      }
      throw lastError;
    });
  };

  const query = search.trim().toLowerCase();
  const attendees = list?.attendees ?? null;
  const walkIns = list?.walkIns ?? [];
  const price = list?.priceRand;
  // Members matching the search who are neither on the list nor already in.
  const taken = new Set([
    ...(attendees ?? []).flatMap((a) => [a.member, ...a.candidates].map((m) => m?.member_id)),
    ...walkIns.map((w) => w.member_id),
  ]);
  const notListed = query.length < 3 ? [] : matches.filter((m) => !taken.has(m.member_id));
  const shown = (attendees ?? []).filter((a) =>
    `${a.firstName} ${a.surname}`.toLowerCase().includes(query)
  );
  const inCount = (attendees ?? []).filter((a) => a.checkedIn).length;

  return (
    <div className="bg-white/60 rounded-2xl border border-text-dark/10 p-5 mb-4">
      <div className="flex items-center justify-between gap-3 flex-wrap mb-3">
        <div className="font-semibold">
          {attendees
            ? `${inCount} of ${attendees.length} sign-ups checked in` +
              (walkIns.length ? ` + ${walkIns.length} not on the list` : "")
            : "Loading sign-ups…"}
        </div>
        <div className="flex gap-2">
          <Link href="/check-in/intensive-email" className={secondary}>
            Email attendees
          </Link>
          <button type="button" className={secondary} disabled={busy} onClick={() => void run(async () => {})}>
            Refresh
          </button>
        </div>
      </div>

      <input
        value={search}
        onChange={(e) => setSearch(e.target.value)}
        placeholder="Type a name…"
        className="w-full px-4 py-4 rounded-xl border-2 border-text-dark/20 text-xl bg-white mb-3"
      />

      {error && (
        <div className="mb-3 bg-pink-accent/10 border border-pink-accent/40 rounded-xl p-3 font-semibold">
          {error}
        </div>
      )}

      <div className="grid grid-cols-1 gap-2">
        {shown.map((a) => (
          <div
            key={a.row}
            className={
              "rounded-xl border-2 p-3 flex items-center justify-between gap-3 flex-wrap " +
              (a.checkedIn ? "border-yellow-accent bg-yellow-accent/20" : "border-text-dark/20 bg-white")
            }
          >
            <div>
              <div className="font-semibold text-lg">
                {a.firstName} {a.surname}
              </div>
              <div className="text-sm text-text-dark/70">
                {[a.role, a.paidLabel, a.dueRand > 0 ? `collect R${a.dueRand}` : ""]
                  .filter(Boolean)
                  .join(" • ")}
              </div>
            </div>

            <div className="flex gap-2 flex-wrap items-center">
              {a.checkedIn ? (
                <>
                  <span className="font-semibold">Checked in ✓</span>
                  <button type="button" className={secondary} disabled={busy} onClick={() =>
                      undo(
                        `${a.firstName} ${a.surname}`,
                        [a.member, ...a.candidates].flatMap((m) => (m ? [m.member_id] : []))
                      )
                    }
                  >
                    Undo
                  </button>
                </>
              ) : a.member ? (
                a.dueRand > 0 ? (
                  ["Cash", "Yoco"].map((via) => (
                    <button
                      key={via}
                      type="button"
                      className={primary}
                      disabled={busy}
                      onClick={() => void run(() => checkIn(a, a.member!.member_id, via))}
                    >
                      Paid {via}: check in
                    </button>
                  ))
                ) : (
                  <button
                    type="button"
                    className={primary}
                    disabled={busy}
                    onClick={() => void run(() => checkIn(a, a.member!.member_id))}
                  >
                    Check in
                  </button>
                )
              ) : (
                <>
                  {a.candidates.map((m) =>
                    (a.dueRand > 0 ? ["Cash", "Yoco"] : [""]).map((via) => (
                      <button
                        key={`${m.member_id}${via}`}
                        type="button"
                        className={secondary}
                        disabled={busy}
                        onClick={() => void run(() => checkIn(a, m.member_id, via))}
                      >
                        Check in as {m.full_name}
                        {via ? ` (${via})` : ""}
                      </button>
                    ))
                  )}
                  <button
                    type="button"
                    className={secondary}
                    disabled={busy}
                    onClick={() => void run(() => addMember(a))}
                  >
                    Add to members
                  </button>
                </>
              )}
            </div>
          </div>
        ))}
        {attendees && shown.length === 0 && (
          <div className="font-semibold">Not on the list: collect R{price} on entry (see below).</div>
        )}
      </div>

      {attendees && (
        <div className="mt-6 rounded-2xl border-2 border-pink-accent/40 bg-pink-accent/10 p-4">
          <div className="font-semibold text-lg">Not on the list? Pay R{price} on entry</div>
          <div className="text-sm text-text-dark/70 mb-3">
            Type their name in the search box above. If they are not found, add them here.
          </div>

          <div className="grid grid-cols-1 gap-2 mb-3">
            {notListed.map((m) => (
              <div key={m.member_id} className="flex items-center justify-between gap-2 flex-wrap">
                <div className="font-semibold">{m.full_name}</div>
                <div className="flex gap-2">
                  {["Cash", "Yoco"].map((via) => (
                    <button
                      key={via}
                      type="button"
                      className={primary}
                      disabled={busy}
                      onClick={() => void run(() => walkIn(m.member_id, via))}
                    >
                      Paid R{price} {via}: check in
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>

          <div className="flex gap-2 flex-wrap items-center">
            <input className={input} placeholder="First name" value={newFirst} onChange={(e) => setNewFirst(e.target.value)} />
            <input className={input} placeholder="Surname" value={newSurname} onChange={(e) => setNewSurname(e.target.value)} />
            <select className={input} aria-label="Role" value={newRole} onChange={(e) => setNewRole(e.target.value)}>
              <option value="I don't know">Role unknown</option>
              <option value="Lead">Lead</option>
              <option value="Follow">Follow</option>
            </select>
            <select className={input} aria-label="Level" value={newLevel} onChange={(e) => setNewLevel(e.target.value)}>
              <option value="first timer">First timer</option>
              <option value="1">Level 1</option>
              <option value="2">Level 2</option>
            </select>
            {["Cash", "Yoco"].map((via) => (
              <button key={via} type="button" className={secondary} disabled={busy} onClick={() => void addWalkIn(via)}>
                Add, paid R{price} {via}
              </button>
            ))}
          </div>

          {walkIns.map((w) => (
            <div key={w.member_id} className="mt-3 flex items-center justify-between gap-2 flex-wrap">
              <div>
                {w.full_name} • R{w.amount} {w.paid_via} • Checked in ✓
              </div>
              <button type="button" className={secondary} disabled={busy} onClick={() => undo(w.full_name, [w.member_id])}>
                Undo
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
