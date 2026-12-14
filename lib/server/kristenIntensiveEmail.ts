// Confirmation email for the Kristen Wallace intensive, sent once payment is confirmed.

import { SendResult, escapeHtml as esc, sendEmailDetailed, siteUrl } from "./email";
import { KRISTEN_INTENSIVE_DETAILS as EV } from "./kristenIntensiveConfig";

const ACCENT = "#1C8AD1";

export async function sendIntensiveConfirmation(opts: {
  email: string;
  firstName: string;
  orderRef: string;
  /** Amount covered by the teacher fund, in cents (0 when none). */
  fundCents?: number;
  /** Amount paid via Yoco, in cents. */
  yocoCents?: number;
}): Promise<SendResult> {
  if (!opts.email) return { ok: false, error: "No email address." };
  const base = siteUrl();
  const name = opts.firstName || "there";
  const fundCents = opts.fundCents ?? 0;
  const yocoCents = opts.yocoCents ?? 0;
  const r = (c: number) => `R${(c / 100).toFixed(2).replace(/\.00$/, "")}`;
  const usesFund = fundCents > 0;
  // Payment lines: what the teacher fund covers and what was paid via Yoco.
  const payments: [string, string][] = usesFund
    ? [
        ["Teacher fund", r(fundCents)],
        ...(yocoCents > 0 ? ([["Paid via Yoco", r(yocoCents)]] as [string, string][]) : []),
      ]
    : [["Paid", yocoCents > 0 ? r(yocoCents) : EV.price]];
  const intro = usesFund
    ? `You're booked for the ${EV.title}.`
    : `Your payment is confirmed and you're booked for the ${EV.title}.`;
  const claimNote = usesFund
    ? `Please remember to submit a claim from the teacher fund for ${r(fundCents)}.`
    : "";
  const subject = `You're booked: ${EV.title}, ${EV.date.replace(/ \d{4}$/, "")}`;

  const text = [
    `Hi ${name},`,
    "",
    intro,
    "",
    `Date: ${EV.date}`,
    `Time: ${EV.time}`,
    `Venue: ${EV.venue}`,
    ...payments.map(([label, value]) => `${label}: ${value}`),
    `Order reference: ${opts.orderRef}`,
    ...(claimNote ? ["", claimNote] : []),
    "",
    "What to bring:",
    ...EV.bring.map((b) => `• ${b}`),
    "",
    "No partner needed. We'll rotate partners during the intensive.",
    "",
    `Want one-on-one time with Kristen? Book a private lesson: ${base}/kristen-privates`,
    "",
    "Questions? Just reply to this email.",
    "",
    "See you on the floor!",
    "WCS Cape Town",
  ].join("\n");

  const row = (label: string, value: string) =>
    `<tr><td style="padding:6px 12px 6px 0;color:#888;font-size:13px;white-space:nowrap;vertical-align:top">${label}</td><td style="padding:6px 0;font-size:15px;font-weight:600">${esc(value)}</td></tr>`;

  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f0eee9;font-family:Helvetica,Arial,sans-serif;color:#282723">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="background:#fff;border-radius:14px;padding:24px">
      <p style="font-size:12px;letter-spacing:2px;text-transform:uppercase;color:${ACCENT};font-weight:700;margin:0 0 6px">${esc(EV.title)}</p>
      <h1 style="font-size:22px;margin:0 0 12px">You're booked, ${esc(name)}! 🎉</h1>
      <p style="font-size:15px;margin:0 0 16px">${usesFund ? "You're booked." : "Your payment is confirmed."} Here are the details.</p>
      <table style="border-collapse:collapse;margin:0 0 16px">
        ${row("Date", EV.date)}
        ${row("Time", EV.time)}
        ${row("Venue", EV.venue)}
        ${payments.map(([label, value]) => row(label, value)).join("")}
        ${row("Reference", opts.orderRef)}
      </table>
      ${claimNote ? `<p style="font-size:14px;margin:0 0 16px;background:#fff8d6;border-radius:8px;padding:10px 12px">${esc(claimNote)}</p>` : ""}
      <div style="background:#e8f3fb;border-radius:10px;padding:12px 14px;font-size:14px;margin:0 0 16px">
        <strong style="color:${ACCENT}">What to bring</strong>
        <ul style="margin:6px 0 0;padding-left:18px">${EV.bring.map((b) => `<li>${esc(b)}</li>`).join("")}</ul>
        <p style="margin:8px 0 0;color:#555">No partner needed. We'll rotate partners during the intensive.</p>
      </div>
      <div style="border:1px solid #e4e2dc;border-radius:10px;padding:14px;text-align:center">
        <p style="margin:0 0 10px;font-size:14px">Want one-on-one time with Kristen?</p>
        <a href="${base}/kristen-privates" style="display:inline-block;background:${ACCENT};color:#fff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:600">Book a private lesson</a>
      </div>
    </div>
    <p style="font-size:12px;color:#888;text-align:center;margin:14px 0 0">Questions? Just reply to this email.<br/>WCS Cape Town</p>
  </div></body></html>`;

  return sendEmailDetailed({ to: opts.email, subject, html, text, source: "kristen_intensive_email" });
}
