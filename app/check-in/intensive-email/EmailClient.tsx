"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

const API = "/api/check-in/kristen-intensive/email";
const input = "w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 bg-white";
const button = "px-4 py-3 rounded-xl border-2 font-semibold disabled:opacity-50";

type Recipient = { email: string; names: string[] };
type Result = { sent: number; failed: { email: string; error: string }[] };

async function call<T>(body?: unknown): Promise<T> {
  const res = await fetch(
    API,
    body
      ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }
      : { cache: "no-store" }
  );
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

export default function EmailClient() {
  const [recipients, setRecipients] = useState<Recipient[] | null>(null);
  const [subject, setSubject] = useState("");
  const [message, setMessage] = useState("");
  const [testTo, setTestTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState("");

  useEffect(() => {
    call<{ recipients: Recipient[]; subject: string; message: string }>()
      .then((data) => {
        setRecipients(data.recipients);
        setSubject(data.subject);
        setMessage(data.message);
      })
      .catch((e: Error) => setStatus(e.message));
  }, []);

  async function send(test: boolean) {
    const count = recipients?.length ?? 0;
    if (!test && !window.confirm(`Send this email to ${count} addresses now?`)) return;
    setBusy(true);
    setStatus(test ? "Sending test…" : "Sending… keep this page open.");
    try {
      const result = await call<Result>({ subject, message, ...(test ? { testTo } : {}) });
      if (test) setStatus(`Test sent to ${testTo}. Check your inbox (and spam).`);
      else if (result.failed.length === 0) setStatus(`Sent to all ${result.sent} addresses.`);
      else
        setStatus(
          `Sent ${result.sent}. Failed: ${result.failed.map((f) => `${f.email} (${f.error})`).join("; ")}. ` +
            "Pressing send again will not repeat the ones that went out."
        );
    } catch (e) {
      setStatus(e instanceof Error ? e.message : "Something went wrong");
    }
    setBusy(false);
  }

  const ready = Boolean(recipients && subject.trim() && message.trim()) && !busy;

  return (
    <main className="min-h-screen px-[5%] py-5">
      <div className="max-w-[720px] mx-auto space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-spartan font-semibold text-2xl">Email intensive attendees</h1>
          <Link href="/check-in" className={`${button} border-text-dark/20 bg-white`}>
            Back
          </Link>
        </div>

        <label className="block">
          <div className="font-semibold mb-1">Subject</div>
          <input className={input} value={subject} onChange={(e) => setSubject(e.target.value)} />
        </label>
        <label className="block">
          <div className="font-semibold mb-1">Message (starts with “Dear [names],” automatically)</div>
          <textarea className={input} rows={16} value={message} onChange={(e) => setMessage(e.target.value)} />
        </label>

        <div className="rounded-2xl border border-text-dark/10 bg-white/60 p-4 space-y-2">
          <div className="font-semibold">1. Send a test</div>
          <input
            className={input}
            type="email"
            placeholder="Your email address"
            value={testTo}
            onChange={(e) => setTestTo(e.target.value)}
          />
          <button
            type="button"
            className={`${button} border-text-dark/20 bg-white`}
            disabled={!ready || !testTo.trim()}
            onClick={() => void send(true)}
          >
            Send test email
          </button>
        </div>

        <div className="rounded-2xl border border-text-dark/10 bg-white/60 p-4 space-y-2">
          <div className="font-semibold">2. Send to everyone</div>
          <button
            type="button"
            className={`${button} border-purple-accent bg-purple-accent text-white`}
            disabled={!ready || !recipients?.length}
            onClick={() => void send(false)}
          >
            {recipients ? `Send to ${recipients.length} addresses` : "Loading…"}
          </button>
          <details>
            <summary className="cursor-pointer">Who gets it</summary>
            <ul className="text-sm mt-2">
              {recipients?.map((r) => (
                <li key={r.email}>
                  {r.names.join(" and ")}: {r.email}
                </li>
              ))}
            </ul>
          </details>
        </div>

        {status && <div className="rounded-xl border border-yellow-accent bg-yellow-accent/20 p-4 font-semibold">{status}</div>}
      </div>
    </main>
  );
}
