import { NextResponse } from "next/server";
import { isCheckinAuthed } from "@/lib/server/checkinAuth";
import {
  DEFAULT_MESSAGE,
  DEFAULT_SUBJECT,
  loadRecipients,
  sendAnnouncement,
} from "@/lib/server/kristenIntensiveAnnouncement";

export const maxDuration = 60; // emails go out one at a time

const EMAIL_REGEX = /^[^\s@,;]+@[^\s@,;]+\.[^\s@,;]+$/;

export async function GET() {
  try {
    if (!(await isCheckinAuthed())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.json({
      recipients: await loadRecipients(),
      subject: DEFAULT_SUBJECT,
      message: DEFAULT_MESSAGE,
    });
  } catch (error) {
    console.error("Intensive email list error:", error);
    return NextResponse.json({ error: "Failed to load recipients" }, { status: 500 });
  }
}

// { subject, message, testTo } sends one test; without testTo, emails everyone.
export async function POST(request: Request) {
  try {
    if (!(await isCheckinAuthed())) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    const body = (await request.json()) as Record<string, unknown>;
    const subject = typeof body.subject === "string" ? body.subject.trim() : "";
    const message = typeof body.message === "string" ? body.message.trim() : "";
    if (!subject || !message) {
      return NextResponse.json({ error: "Subject and message are required" }, { status: 400 });
    }

    const recipients = await loadRecipients();

    if (body.testTo !== undefined) {
      const to = String(body.testTo).trim();
      if (!EMAIL_REGEX.test(to)) {
        return NextResponse.json({ error: "Enter one valid test email address" }, { status: 400 });
      }
      // Greet the tester by name if they are on the list, else preview a shared-address greeting.
      const sample =
        recipients.find((r) => r.email === to.toLowerCase()) ??
        recipients.find((r) => r.names.length > 1) ??
        recipients[0];
      const result = await sendAnnouncement({ to, names: sample?.names ?? [], subject, message, test: true });
      return result.ok
        ? NextResponse.json({ sent: 1, failed: [] })
        : NextResponse.json({ error: result.error }, { status: 502 });
    }

    let sent = 0;
    const failed: { email: string; error: string }[] = [];
    for (const r of recipients) {
      const result = await sendAnnouncement({ to: r.email, names: r.names, subject, message });
      if (result.ok) sent++;
      else failed.push({ email: r.email, error: result.error ?? "Unknown error" });
      await new Promise((resolve) => setTimeout(resolve, 600)); // Resend rate limit
    }
    return NextResponse.json({ sent, failed });
  } catch (error) {
    console.error("Intensive email send error:", error);
    return NextResponse.json({ error: "Sending failed" }, { status: 500 });
  }
}
