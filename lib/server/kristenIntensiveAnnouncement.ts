// One-off email to everyone coming to the Kristen Wallace intensive.

import { createHash } from "crypto";
import { escapeHtml as esc, sendEmailDetailed, SendResult } from "./email";
import { readBookingRows } from "./kristenIntensiveBookings";
import { BOOKED_STATUSES } from "./kristenIntensiveConfig";

export const DEFAULT_SUBJECT = "Kristen Wallace intensive today: where to go and what to bring";

export const DEFAULT_MESSAGE = `We're so excited to see you at the Kristen Wallace intensive today, Wednesday 16 December, 15:00 to 17:00.

Where: Pinelands North Primary School. The entrance is on Richmond Ave, close to the corner of Richmond and Wythenshawe Ave.

Please arrive 10 minutes early (14:50) so that we can check everyone in and get name tags.

Remember to bring water and dance shoes or socks. It's a wooden floor.

We will rotate partners during the class as usual.

See you there!
WCS Cape Town`;

export type Recipient = { email: string; names: string[] };

/** "Hanna", "Hanna and Lenerd", "Ann, Ben and Cat". */
export function joinNames(names: string[]): string {
  return names.length < 2
    ? names.join("")
    : `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

/** One entry per email address: confirmed bookings and people paying at the venue. */
export async function loadRecipients(): Promise<Recipient[]> {
  const rows = await readBookingRows();
  const byEmail = new Map<string, string[]>();
  for (const row of rows.slice(1)) {
    const email = (row[1] ?? "").trim().toLowerCase();
    const firstName = (row[2] ?? "").trim();
    const status = (row[7] ?? "").trim().toLowerCase();
    if (!email.includes("@") || !(BOOKED_STATUSES.has(status) || status.includes("venue"))) continue;
    const names = byEmail.get(email) ?? [];
    if (firstName && !names.some((n) => n.toLowerCase() === firstName.toLowerCase())) {
      names.push(firstName);
    }
    byEmail.set(email, names);
  }
  return [...byEmail].map(([email, names]) => ({ email, names }));
}

export function sendAnnouncement(opts: {
  to: string;
  names: string[];
  subject: string;
  message: string;
  test?: boolean;
}): Promise<SendResult> {
  const greeting = `Dear ${joinNames(opts.names) || "dancer"},`;
  const subject = opts.test ? `[TEST] ${opts.subject}` : opts.subject;
  const text = `${greeting}\n\n${opts.message}`;
  const html = `<!DOCTYPE html><html><body style="margin:0;background:#f0eee9;font-family:Helvetica,Arial,sans-serif;color:#282723">
  <div style="max-width:560px;margin:0 auto;padding:24px 16px">
    <div style="background:#fff;border-radius:14px;padding:24px;font-size:15px;line-height:1.5">
      ${text
        .split(/\n{2,}/)
        .map((p) => `<p style="margin:0 0 14px">${esc(p).replace(/\n/g, "<br/>")}</p>`)
        .join("")}
    </div>
  </div></body></html>`;

  return sendEmailDetailed({
    to: opts.to,
    subject,
    text,
    html,
    source: "kristen_intensive_announcement",
    // Tests must always arrive; real sends must not repeat.
    idempotencyKey: opts.test
      ? undefined
      : "kw-announce-" + createHash("sha256").update([opts.to, subject, text].join("\n")).digest("hex"),
  });
}
