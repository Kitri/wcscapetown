// Sends email through Resend. Does nothing (returns false) until RESEND_API_KEY is set.
// Never throws: callers should not fail because an email didn't go out.

import { logError, logInfo } from "@/lib/blobLogger";

export const DEFAULT_FROM = process.env.EMAIL_FROM ?? "WCS Cape Town <bookings@wcscapetown.co.za>";
export const DEFAULT_REPLY_TO = process.env.EMAIL_REPLY_TO ?? "hello@wcscapetown.co.za";

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_BASE_URL ?? "https://wcscapetown.co.za").replace(/\/$/, "");
}

export type SendResult = { ok: boolean; error?: string };

export async function sendEmail(opts: Parameters<typeof sendEmailDetailed>[0]): Promise<boolean> {
  return (await sendEmailDetailed(opts)).ok;
}

export async function sendEmailDetailed(opts: {
  to: string;
  subject: string;
  html: string;
  text: string;
  from?: string;
  replyTo?: string;
  source: string; // for logs
  idempotencyKey?: string; // Resend ignores a repeat with the same key for 24h
}): Promise<SendResult> {
  const key = process.env.RESEND_API_KEY;
  if (!key) return { ok: false, error: "RESEND_API_KEY isn't set on this deployment. Add it in Vercel, then redeploy." };
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${key}`,
        "Content-Type": "application/json",
        ...(opts.idempotencyKey ? { "Idempotency-Key": opts.idempotencyKey } : {}),
      },
      body: JSON.stringify({
        from: opts.from ?? DEFAULT_FROM,
        to: [opts.to],
        reply_to: opts.replyTo ?? DEFAULT_REPLY_TO,
        subject: opts.subject,
        html: opts.html,
        text: opts.text,
      }),
    });
    if (!res.ok) {
      const body = await res.text();
      logError(opts.source, "Resend rejected email", { status: res.status, body: body.slice(0, 500) }).catch(console.error);
      let message = body;
      try {
        message = (JSON.parse(body) as { message?: string }).message ?? body;
      } catch {
        // keep raw body
      }
      return { ok: false, error: `Resend said (${res.status}): ${message.slice(0, 300)}` };
    }
    logInfo(opts.source, "Email sent", { subject: opts.subject }).catch(console.error);
    return { ok: true };
  } catch (err) {
    logError(opts.source, "Email send failed", {}, err instanceof Error ? err : new Error(String(err))).catch(console.error);
    return { ok: false, error: `Couldn't reach Resend: ${err instanceof Error ? err.message : String(err)}` };
  }
}
