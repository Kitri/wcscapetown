// Booking emails for Kristen's private lessons, sent through Resend.
// Nothing is sent (and nothing breaks) until RESEND_API_KEY is set.
//
// Env:
//   RESEND_API_KEY          required to send
//   KRISTEN_PRIVATES_FROM   default "WCS Cape Town <bookings@wcscapetown.co.za>"
//   KRISTEN_PRIVATES_REPLY_TO default "hello@wcscapetown.co.za"
//   NEXT_PUBLIC_BASE_URL    used for the "manage your booking" link

import { logError, logInfo } from "@/lib/blobLogger";
import { Derived, Entry, bookingRowsForCode, derive, getRateInfo, loadEntries, locationFor } from "./kristenPrivates";
import { dayLabels, formatRand, sortSlotIds, zarFor } from "@/lib/kristenPrivates/shared";

const FROM = process.env.KRISTEN_PRIVATES_FROM ?? "WCS Cape Town <bookings@wcscapetown.co.za>";
const REPLY_TO = process.env.KRISTEN_PRIVATES_REPLY_TO ?? "hello@wcscapetown.co.za";
const ACCENT = "#1C8AD1";

export type BookingEmailKind = "confirmed" | "updated" | "cancelled";

function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

async function send(to: string, subject: string, html: string, text: string): Promise<boolean> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from: FROM, to: [to], reply_to: REPLY_TO, subject, html, text }),
    });
    if (!res.ok) {
      const body = await res.text();
      logError("kristen_privates_email", "Resend rejected email", { status: res.status, body: body.slice(0, 500) }).catch(console.error);
      return false;
    }
    logInfo("kristen_privates_email", "Email sent", { subject }).catch(console.error);
    return true;
  } catch (err) {
    logError("kristen_privates_email", "Email send failed", {}, err instanceof Error ? err : new Error(String(err))).catch(console.error);
    return false;
  }
}

/**
 * Emails the student the current state of their booking.
 * `changes` are short lines describing what just happened (shown at the top).
 * Never throws: a failed email must not fail the booking.
 */
export async function sendBookingEmail(code: string, kind: BookingEmailKind, changes: string[] = []): Promise<boolean> {
  if (!process.env.RESEND_API_KEY) return false;
  try {
    const entries = await loadEntries();
    const d = derive(entries);
    const rows = bookingRowsForCode(entries, code);
    const active = rows.filter((r) => r.status === "active");
    const contact = active[0] ?? rows[rows.length - 1];
    if (!contact?.email) return false;
    const rate = await getRateInfo(d.config);
    if (kind === "updated" && active.length === 0) kind = "cancelled";
    const { subject, html, text } = render(kind, code, contact, active, d, changes, rate);
    return await send(contact.email, subject, html, text);
  } catch (err) {
    logError("kristen_privates_email", "Building email failed", { code }, err instanceof Error ? err : new Error(String(err))).catch(console.error);
    return false;
  }
}

function render(
  kind: BookingEmailKind,
  code: string,
  contact: Entry,
  active: Entry[],
  d: Derived,
  changes: string[],
  rate: Awaited<ReturnType<typeof getRateInfo>>
) {
  const base = (process.env.NEXT_PUBLIC_BASE_URL ?? "https://wcscapetown.co.za").replace(/\/$/, "");
  const manageUrl = `${base}/kristen-privates/manage?code=${encodeURIComponent(code)}`;
  const name = contact.firstName || "there";

  const subject =
    kind === "confirmed"
      ? `You're booked: private lessons with Kristen (${code})`
      : kind === "cancelled"
        ? `Your private lessons with Kristen are cancelled (${code})`
        : `Your private lessons with Kristen have changed (${code})`;

  const intro =
    kind === "confirmed"
      ? "You're booked for private lessons with Kristen Wallace. Here are your details."
      : kind === "cancelled"
        ? "Your private lesson booking with Kristen has been cancelled."
        : "Your private lesson booking with Kristen has been updated. Here's where it stands now.";

  // Lessons grouped by day
  const byDay = new Map<string, Entry[]>();
  for (const id of sortSlotIds(active.map((r) => r.slotId))) {
    const r = active.find((x) => x.slotId === id)!;
    (byDay.get(r.dateKey) ?? byDay.set(r.dateKey, []).get(r.dateKey)!).push(r);
  }

  const n = active.length;
  const total = n ? `${n} lesson${n === 1 ? "" : "s"} · $${n * rate.usd} (about ${formatRand(zarFor(n, rate))})` : "";
  const paypal = d.config.paypal ? `PayPal: ${d.config.paypal}` : "PayPal (Kristen will share her details)";

  // ── Plain text
  const textLines: string[] = [`Hi ${name},`, "", intro];
  if (changes.length) textLines.push("", ...changes.map((c) => `• ${c}`));
  textLines.push("", `Booking code: ${code}`);
  if (n) {
    textLines.push("", "Your lessons:");
    for (const [dateKey, rows] of byDay) {
      textLines.push(`${dayLabels(dateKey).label}: ${rows.map((r) => `${r.start}–${r.end}`).join(", ")}`);
      for (const loc of new Set(rows.map((r) => locationFor(d, r)))) textLines.push(`  Venue: ${loc}`);
    }
    textLines.push(
      "",
      total,
      `Pay Kristen directly: cash in rand on the day, or ${paypal}.`,
      "",
      `View, change or cancel your booking: ${manageUrl}`
    );
  } else if (kind !== "cancelled") {
    textLines.push("", "You have no lessons booked on this code right now.");
  }
  if (kind === "cancelled") textLines.push("", `Changed your mind? Book again at ${base}/kristen-privates`);
  textLines.push("", "Questions? Just reply to this email.", "", "WCS Cape Town");
  const text = textLines.join("\n");

  // ── HTML
  const dayBlocks = [...byDay.entries()]
    .map(([dateKey, rows]) => {
      const times = rows.map((r) => `<span style="display:inline-block;background:#e8f3fb;border-radius:6px;padding:4px 10px;margin:2px 4px 2px 0;font-weight:600">${r.start}–${r.end}</span>`).join("");
      const locs = [...new Set(rows.map((r) => locationFor(d, r)))]
        .map((l) => `<div style="color:#555;font-size:14px;margin-top:6px">📍 ${esc(l)}</div>`)
        .join("");
      return `<div style="border:1px solid #e4e2dc;border-radius:10px;margin:0 0 10px;overflow:hidden">
        <div style="background:${ACCENT};color:#fff;padding:8px 14px;font-weight:600">${dayLabels(dateKey).label}</div>
        <div style="padding:12px 14px">${times}${locs}</div></div>`;
    })
    .join("");

  const changesHtml = changes.length
    ? `<div style="background:#fff8e1;border:1px solid #f3dc8a;border-radius:10px;padding:12px 14px;margin:0 0 16px;font-size:14px">${changes
        .map((c) => `<div>• ${esc(c)}</div>`)
        .join("")}</div>`
    : "";

  const lessonsHtml = n
    ? `${dayBlocks}
      <p style="margin:6px 0 16px;font-size:15px"><strong>${esc(total)}</strong></p>
      <div style="background:#e8f3fb;border-radius:10px;padding:12px 14px;font-size:14px;margin-bottom:20px">
        <strong style="color:${ACCENT}">Paying Kristen</strong><br/>
        You pay Kristen directly, not WCS Cape Town: cash in rand (the equivalent on the day), or ${esc(paypal)}.
      </div>
      <p style="text-align:center;margin:0 0 8px">
        <a href="${manageUrl}" style="display:inline-block;background:${ACCENT};color:#fff;text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600">View, change or cancel</a>
      </p>`
    : kind === "cancelled"
      ? `<p style="text-align:center"><a href="${base}/kristen-privates" style="color:${ACCENT};font-weight:600">Changed your mind? Book again</a></p>`
      : `<p>You have no lessons booked on this code right now.</p>`;

  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f0eee9;font-family:Helvetica,Arial,sans-serif;color:#282723">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="background:#fff;border-radius:14px;padding:24px">
      <p style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${ACCENT};font-weight:700;margin:0 0 6px">Private lessons with Kristen Wallace</p>
      <h1 style="font-size:22px;margin:0 0 12px">Hi ${esc(name)} 👋</h1>
      <p style="font-size:15px;margin:0 0 16px">${intro}</p>
      ${changesHtml}
      <div style="border:2px dashed #9cc8e8;border-radius:10px;padding:12px;text-align:center;margin:0 0 18px">
        <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;color:#888">Booking code</div>
        <div style="font-family:Menlo,Consolas,monospace;font-size:26px;font-weight:700;color:${ACCENT};letter-spacing:2px">${code}</div>
      </div>
      ${lessonsHtml}
    </div>
    <p style="font-size:12px;color:#888;text-align:center;margin:14px 0 0">Questions? Just reply to this email.<br/>WCS Cape Town</p>
  </div></body></html>`;

  return { subject, html, text };
}
