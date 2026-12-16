"use client";

import {
  CLASSES_PER_MONTH,
  CREDIT_USED_REASON,
  NO_CREDIT,
  SESSION_ROLES,
  SessionCredit,
  SessionKind,
  SessionRole,
  creditUsedNote,
  dayEntryPrice,
  describeSessions,
  monthlyPassPrice,
  remainingRolloverSessions,
  sessionKindOfRole,
  sessionReason,
  totalSessions,
} from "@/lib/sessionCredit";

import Image from "next/image";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import KristenIntensivePanel from "./KristenIntensivePanel";
import {
  KRISTEN_INTENSIVE_CHECKIN_EVENT,
  KRISTEN_INTENSIVE_DATE_ISO,
} from "@/lib/kristenIntensiveCheckin";

type Member = {
  member_id: number;
  first_name: string;
  surname: string;
  full_name: string;
  role: string;
  level: string;
  pensionerStudent: string;
};

type ThursdayBulkCandidate = {
  member_id: number;
  full_name: string;
  last_seen_date: string;
  sessions_attended: number;
  already_checked_in: boolean;
};

type ThursdayBulkCandidatesResponse = {
  date: string;
  event: string;
  session_dates: string[];
  candidates: ThursdayBulkCandidate[];
};

// Volunteer / teaching session info, returned whether or not free entry applies.
type FreeEntrySessionInfo = {
  // Tonight's free-entry session, if any (door volunteer from Free Entry, or roster).
  session_role?: SessionRole | null;
  on_monthly_pass?: boolean;
  // Sessions this month's pass already paid for that have not been worked yet.
  included_sessions_remaining?: number;
  // Door volunteer / teaching dates assigned for later this month.
  upcoming_sessions?: { date: string; role: SessionRole }[];
};

type FreeEntryResponse = FreeEntrySessionInfo &
  (
    | { applies: false; today: string }
    | {
        applies: true;
        today: string;
        entry_type: string;
        applicable_date: string;
        details: string;
        reason: string;
        paid_amount_override?: number;
      }
  );

type CostsResponse = {
  today: string;
  isFirstMonday: boolean;
  showMonthly: boolean;
  isTuesday: boolean;
  costs: Record<string, number>;
};

type NewMemberPayload = {
  firstName: string;
  surname: string;
  contactNumber?: string;
  email?: string;
  feedbackConsent?: boolean;
  role: "Lead" | "Follow" | "I don't know";
  level: "first timer" | "1" | "2";
  concession?: "pensioner" | "student";
  level2Reason?: "International experience" | "Teacher approval received";
  howFoundUs?: string;
  visitor?: boolean;
};

const THURSDAY_TYPES = ["Practice"] as const;
const STRICTLY_SOCIAL_TYPES = ["Social only"] as const;

const LEVEL_2_TUESDAY_PRICE = 50;

// Door volunteers (welcoming committee) get free entry, like teachers.
const WELCOMING_TYPE = "Welcoming committee";

const ZA_TIME_ZONE = "Africa/Johannesburg";

const CHECKIN_EVENT_OPTIONS = [
  "Monday Plumstead",
  "Thursday Pinelands",
  "Strictly Social",
  "Bootcamp",
  KRISTEN_INTENSIVE_CHECKIN_EVENT,
] as const;

type CheckinEvent = (typeof CHECKIN_EVENT_OPTIONS)[number];
type CheckinWeekday = "Monday" | "Tuesday" | "Thursday" | "Saturday" | "Any";

function getZaTodayISO(): string {
  return formatZaDateInputValue(new Date());
}

function formatZaDateInputValue(date: Date): string {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: ZA_TIME_ZONE,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);

    const year = parts.find((p) => p.type === "year")?.value ?? "";
    const month = parts.find((p) => p.type === "month")?.value ?? "";
    const day = parts.find((p) => p.type === "day")?.value ?? "";
    const candidate = `${year}-${month}-${day}`;
    if (/^\d{4}-\d{2}-\d{2}$/.test(candidate)) return candidate;
  } catch {
    // fall through to backup formatters
  }

  const localeCandidate = date.toLocaleDateString("en-CA", {
    timeZone: ZA_TIME_ZONE,
  });
  if (/^\d{4}-\d{2}-\d{2}$/.test(localeCandidate)) return localeCandidate;

  // Last-resort fallback from ZA-localized Date object.
  const zaLocalized = new Date(
    date.toLocaleString("en-US", { timeZone: ZA_TIME_ZONE })
  );
  if (!Number.isNaN(zaLocalized.getTime())) {
    const y = zaLocalized.getFullYear();
    const m = String(zaLocalized.getMonth() + 1).padStart(2, "0");
    const d = String(zaLocalized.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  // Absolute final fallback — avoids empty date value on any platform.
  return date.toISOString().slice(0, 10);
}

function weekdayZa(dateISO: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateISO)) return "";

  // Midday to avoid timezone boundaries.
  const d = new Date(`${dateISO}T12:00:00+02:00`);
  if (Number.isNaN(d.getTime())) return "";

  return new Intl.DateTimeFormat("en-US", {
    weekday: "long",
    timeZone: ZA_TIME_ZONE,
  }).format(d);
}

function defaultEventForDateISO(dateISO: string): CheckinEvent {
  if (dateISO === KRISTEN_INTENSIVE_DATE_ISO) return KRISTEN_INTENSIVE_CHECKIN_EVENT;
  const weekday = weekdayZa(dateISO);
  switch (weekday) {
    case "Monday":
      return "Monday Plumstead";
    case "Tuesday":
      return "Monday Plumstead";
    case "Thursday":
      return "Thursday Pinelands";
    case "Saturday":
      return "Strictly Social";
    default:
      return "Monday Plumstead";
  }
}

function weekdayForEvent(event: CheckinEvent): CheckinWeekday {
  if (event.startsWith("Monday")) return "Monday";
  if (event.startsWith("Tuesday")) return "Tuesday";
  if (event.startsWith("Thursday")) return "Thursday";
  if (event === "Strictly Social") return "Any";
  return "Saturday";
}

function mostRecentDateForWeekday(targetWeekday: CheckinWeekday, referenceDateISO: string): string {
  const validReference = /^\d{4}-\d{2}-\d{2}$/.test(referenceDateISO)
    ? referenceDateISO
    : getZaTodayISO();
  if (targetWeekday === "Any") return validReference;

  const base = new Date(`${validReference}T12:00:00+02:00`);
  if (Number.isNaN(base.getTime())) return getZaTodayISO();

  const dayIndex: Record<string, number> = {
    Sunday: 0,
    Monday: 1,
    Tuesday: 2,
    Wednesday: 3,
    Thursday: 4,
    Friday: 5,
    Saturday: 6,
  };

  const currentWeekday = weekdayZa(validReference);
  const currentIdx = dayIndex[currentWeekday];
  const targetIdx = dayIndex[targetWeekday];

  if (currentIdx === undefined || targetIdx === undefined) {
    return validReference;
  }

  const daysBack = (currentIdx - targetIdx + 7) % 7;
  base.setDate(base.getDate() - daysBack);

  return formatZaDateInputValue(base);
}

function formatZar(amount: number): string {
  return Number.isInteger(amount) ? `R${amount}` : `R${amount.toFixed(2)}`;
}

function formatRole(role: string): string {
  const r = (role ?? "").trim().toUpperCase();
  switch (r) {
    case "L":
      return "Lead";
    case "F":
      return "Follow";
    case "L/F":
      return "Lead / Follow";
    case "F/L":
      return "Follow / Lead";
    default:
      return "Unknown";
  }
}

function normalizePensionerStudent(v: string): "pensioner" | "student" | "" {
  const s = (v ?? "").trim().toLowerCase();
  if (s.includes("pension")) return "pensioner";
  if (s.includes("student")) return "student";
  return "";
}

function isLevel2Member(level: string): boolean {
  const v = (level ?? "").trim().toLowerCase();
  if (!v) return false;
  return v === "2" || v === "level 2" || v.includes("2");
}

function getZaMinutesSinceMidnight(date: Date = new Date()): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: ZA_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(date);

  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? "0");
  const minute = Number(parts.find((p) => p.type === "minute")?.value ?? "0");
  if (!Number.isFinite(hour) || !Number.isFinite(minute)) return 24 * 60;
  return hour * 60 + minute;
}

async function fetchJson<T>(input: RequestInfo, init?: RequestInit): Promise<T> {
  const res = await fetch(input, init);
  if (!res.ok) {
    const msg = await res.text().catch(() => "");
    throw new Error(msg || `Request failed (${res.status})`);
  }
  return (await res.json()) as T;
}

function PillButton({
  children,
  onClick,
  selected,
  disabled,
}: {
  children: React.ReactNode;
  onClick: () => void;
  selected?: boolean;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={
        "px-5 py-4 rounded-xl border-2 text-lg font-semibold text-left transition-colors " +
        (disabled
          ? "opacity-40 border-text-dark/20"
          : selected
            ? "border-pink-accent bg-pink-accent/10"
            : "border-text-dark/20 bg-white hover:border-text-dark/40")
      }
    >
      {children}
    </button>
  );
}

function Modal({
  title,
  open,
  onClose,
  children,
}: {
  title: string;
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[2000] bg-text-dark/50 flex items-end md:items-center justify-center p-3">
      <div className="bg-cloud-dancer w-full max-w-[720px] max-h-[90vh] rounded-2xl border border-text-dark/10 shadow-2xl overflow-hidden flex flex-col">
        <div className="flex items-center justify-between px-5 py-4 border-b border-text-dark/10 bg-white/60">
          <h2 className="font-spartan font-semibold text-xl">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-text-dark/70 hover:text-text-dark font-semibold"
          >
            Close
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

function AddNewPersonForm({
  open,
  onClose,
  onCreated,
  dateISO,
  event,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (member: Member) => void;
  dateISO: string;
  event: CheckinEvent;
}) {
  const [firstName, setFirstName] = useState("");
  const [surname, setSurname] = useState("");
  const [contactNumber, setContactNumber] = useState("");
  const [email, setEmail] = useState("");
  const [feedbackConsent, setFeedbackConsent] = useState(false);
  const [role, setRole] = useState<NewMemberPayload["role"]>("I don't know");
  const [level, setLevel] = useState<NewMemberPayload["level"]>("first timer");
  const [concession, setConcession] = useState<"" | "pensioner" | "student">("");
  const [howFoundUs, setHowFoundUs] = useState("");
  const [visitor, setVisitor] = useState(false);
  const [level2Reason, setLevel2Reason] = useState<
    NewMemberPayload["level2Reason"] | ""
  >("");

  const [showLevelDescription, setShowLevelDescription] = useState(false);

  const [infoPersonalOpen, setInfoPersonalOpen] = useState(false);
  const [infoContactOpen, setInfoContactOpen] = useState(false);
  const [infoDancerOpen, setInfoDancerOpen] = useState(false);
  const [infoAdditionalOpen, setInfoAdditionalOpen] = useState(false);

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setError(null);
  }, [open]);

  useEffect(() => {
    if (level !== "2") {
      setLevel2Reason("");
    }
  }, [level]);

  async function submit() {
    setError(null);

    if (!firstName.trim() || !surname.trim()) {
      setError("First name and surname are required.");
      return;
    }

    const emailTrim = email.trim();
    const contactTrim = contactNumber.trim();

    const isValidEmail = (v: string) => {
      if (!v) return true;
      return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
    };

    const isValidPhone = (v: string) => {
      if (!v) return true;
      const digits = v.replace(/[^0-9]/g, "");
      return digits.length >= 9 && digits.length <= 15;
    };

    if (!isValidEmail(emailTrim)) {
      setError("Please enter a valid email address.");
      return;
    }

    if (!isValidPhone(contactTrim)) {
      setError("Please enter a valid contact number.");
      return;
    }

    if ((emailTrim || contactTrim) && !feedbackConsent) {
      setError(
        "Consent box needs to be checked if contact details are given."
      );
      return;
    }

    if (level === "2" && !level2Reason) {
      setError("Please select why they are joining Level 2.");
      return;
    }

    setSaving(true);
    try {
      const payload: NewMemberPayload & { date: string; event: string } = {
        firstName: firstName.trim(),
        surname: surname.trim(),
        contactNumber: contactTrim || undefined,
        email: emailTrim || undefined,
        feedbackConsent,
        role,
        level,
        concession: concession || undefined,
        level2Reason:
          level === "2"
            ? (level2Reason as NewMemberPayload["level2Reason"])
            : undefined,
        howFoundUs: howFoundUs.trim() || undefined,
        visitor,
        date: dateISO,
        event,
      };

      const res = await fetchJson<{ member: Member }>("/api/check-in/members", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      // reset form
      setFirstName("");
      setSurname("");
      setContactNumber("");
      setEmail("");
      setFeedbackConsent(false);
      setRole("I don't know");
      setLevel("first timer");
      setConcession("");
      setHowFoundUs("");
      setVisitor(false);
      setLevel2Reason("");

      onCreated(res.member);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to add member");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Modal title="Add new person" open={open} onClose={onClose}>
      <div className="space-y-5">
        <div className="flex items-center justify-between gap-3">
          <div className="font-spartan font-semibold text-lg">Required Personal Information</div>
          <button
            type="button"
            onClick={() => setInfoPersonalOpen((v) => !v)}
            className={
              "w-8 h-8 rounded-full border font-bold flex items-center justify-center transition-colors " +
              (infoPersonalOpen
                ? "bg-yellow-accent/20 border-yellow-accent text-text-dark"
                : "bg-white border-text-dark/20 text-text-dark/60 hover:text-text-dark")
            }
            aria-label="Personal information help"
            title="Info"
          >
            i
          </button>
        </div>

        {infoPersonalOpen && (
          <div className="bg-yellow-accent/20 rounded-xl border border-yellow-accent p-4 text-sm text-text-dark/90">
            They can type their name themselves if it&apos;s easier
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-2">
            <div className="font-semibold">First name (required)</div>
            <input
              value={firstName}
              onChange={(e) => setFirstName(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
              autoCapitalize="words"
            />
          </label>

          <label className="space-y-2">
            <div className="font-semibold">Surname (required)</div>
            <input
              value={surname}
              onChange={(e) => setSurname(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
              autoCapitalize="words"
            />
          </label>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="font-spartan font-semibold text-lg">
            <span className="italic">Optional</span> Contact information
          </div>
          <button
            type="button"
            onClick={() => setInfoContactOpen((v) => !v)}
            className={
              "w-8 h-8 rounded-full border font-bold flex items-center justify-center transition-colors " +
              (infoContactOpen
                ? "bg-yellow-accent/20 border-yellow-accent text-text-dark"
                : "bg-white border-text-dark/20 text-text-dark/60 hover:text-text-dark")
            }
            aria-label="Contact information help"
            title="Info"
          >
            i
          </button>
        </div>

        {infoContactOpen && (
          <div className="bg-yellow-accent/20 rounded-xl border border-yellow-accent p-4 text-sm text-text-dark/90">
            Ask for a contact number or email (only one is fine). If they give you one, ask:
            <span className="font-semibold">
              {" "}“Is it OK if we use that to ask for feedback very occasionally?”
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-2">
            <div className="font-semibold">Contact number (optional)</div>
            <input
              value={contactNumber}
              onChange={(e) => setContactNumber(e.target.value)}
              inputMode="tel"
              className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
            />
          </label>

          <label className="space-y-2">
            <div className="font-semibold">Email (optional)</div>
            <input
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              inputMode="email"
              className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
            />
          </label>
        </div>

        <label className="flex items-start gap-3 bg-white/60 rounded-xl border border-text-dark/10 p-4">
          <input
            type="checkbox"
            checked={feedbackConsent}
            onChange={(e) => setFeedbackConsent(e.target.checked)}
            className="mt-1"
          />
          <div>
            <div className="font-semibold">
              Consent to feedback follow-up (required if given contact information)
            </div>
          </div>
        </label>

        <div className="flex items-center justify-between gap-3">
          <div className="font-spartan font-semibold text-lg">Dancer Details (required)</div>
          <button
            type="button"
            onClick={() => setInfoDancerOpen((v) => !v)}
            className={
              "w-8 h-8 rounded-full border font-bold flex items-center justify-center transition-colors " +
              (infoDancerOpen
                ? "bg-yellow-accent/20 border-yellow-accent text-text-dark"
                : "bg-white border-text-dark/20 text-text-dark/60 hover:text-text-dark")
            }
            aria-label="Dancer details help"
            title="Info"
          >
            i
          </button>
        </div>

        {infoDancerOpen && (
          <div className="bg-yellow-accent/20 rounded-xl border border-yellow-accent p-4 text-sm text-text-dark/90">
            Ask if they&apos;re joining as a lead or a follow. If they&apos;re unsure, choose “I don&apos;t know”.
            Ask them about their wcs dance experience
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-2">
            <div className="font-semibold">Role (required)</div>
            <select
              value={role}
              onChange={(e) => setRole(e.target.value as NewMemberPayload["role"])}
              className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
            >
              <option>Lead</option>
              <option>Follow</option>
              <option>I don&apos;t know</option>
            </select>
          </label>

          <label className="space-y-2">
            <div className="flex items-center justify-between gap-3">
              <div className="font-semibold">Level (required)</div>
              <button
                type="button"
                onClick={() => setShowLevelDescription((v) => !v)}
                className="text-pink-accent font-bold italic underline"
              >
                Level description
              </button>
            </div>
            <select
              value={level}
              onChange={(e) => setLevel(e.target.value as NewMemberPayload["level"])}
              className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
            >
              <option value="first timer">first timer</option>
              <option value="1">1</option>
              <option value="2">2</option>
            </select>
          </label>

          {showLevelDescription && (
            <div className="md:col-span-2 bg-pink-accent/10 border border-pink-accent/40 rounded-xl p-4 text-sm text-text-dark/90 space-y-2">
              <div>
                <span className="font-semibold italic">First Timer:</span> Has never done WCS or can&apos;t remember anything from way back when they did
              </div>
              <div>
                <span className="font-semibold italic">Level 1:</span> Has done some classes locally, knows at least basic the sugar push and one type of pass. They&apos;re not yet comfortable with social dancing.
              </div>
              <div>
                <span className="font-semibold italic">Level 2:</span> Comfortable with 5 basics and variations thereof, can social dance with a variety of levels and interested in being more musical, not only using the beat of the music.
              </div>
              <div>
                <span className="font-semibold italic">International visitors:</span> If they have been frequently dancing WCS internationally for more than a year, they can join level 2 without approval. If it&apos;s less, ask a teacher for advice.
              </div>
            </div>
          )}
        </div>

        <label className="space-y-2 block">
          <div className="font-semibold">Student or pensioner (optional)</div>
          <select
            value={concession}
            onChange={(e) => setConcession(e.target.value as "" | "pensioner" | "student")}
            className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
          >
            <option value="">Neither</option>
            <option value="student">Student</option>
            <option value="pensioner">Pensioner</option>
          </select>
        </label>

        {level === "2" && (
          <label className="space-y-2">
            <div className="font-semibold">Level 2 — why?</div>
            <select
              value={level2Reason}
              onChange={(e) =>
                setLevel2Reason(
                  e.target.value as NewMemberPayload["level2Reason"]
                )
              }
              className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
            >
              <option value="">Select one…</option>
              <option value="International experience">International experience</option>
              <option value="Teacher approval received">Teacher approval received</option>
            </select>
          </label>
        )}

        {level === "first timer" && (
          <div className="bg-pink-accent/10 border-2 border-pink-accent/40 rounded-xl p-4">
            <div className="font-semibold text-pink-accent">First timer note</div>
            <div className="text-sm text-text-dark/80">
              Newcomers will be taken separately at the same time as Level 1.
            </div>
          </div>
        )}

        <div className="flex items-center justify-between gap-3">
          <div className="font-spartan font-semibold text-lg">Optional Additional Information</div>
          <button
            type="button"
            onClick={() => setInfoAdditionalOpen((v) => !v)}
            className={
              "w-8 h-8 rounded-full border font-bold flex items-center justify-center transition-colors " +
              (infoAdditionalOpen
                ? "bg-yellow-accent/20 border-yellow-accent text-text-dark"
                : "bg-white border-text-dark/20 text-text-dark/60 hover:text-text-dark")
            }
            aria-label="Additional information help"
            title="Info"
          >
            i
          </button>
        </div>

        {infoAdditionalOpen && (
          <div className="bg-yellow-accent/20 rounded-xl border border-yellow-accent p-4 text-sm text-text-dark/90">
            To help us focus our efforts on the right channels to grow this beautiful dance in Cape Town
          </div>
        )}

        <label className="space-y-2">
          <div className="font-semibold">How did you find us? (optional)</div>
          <input
            value={howFoundUs}
            onChange={(e) => setHowFoundUs(e.target.value)}
            className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
          />
        </label>

        <label className="flex items-start gap-3 bg-white/60 rounded-xl border border-text-dark/10 p-4">
          <input
            type="checkbox"
            checked={visitor}
            onChange={(e) => setVisitor(e.target.checked)}
            className="mt-1"
          />
          <div>
            <div className="font-semibold">Visitor (optional)</div>
            <div className="text-sm text-text-dark/70">
              Check if they are from out of town.
            </div>
          </div>
        </label>

        <div className="sticky bottom-0 bg-cloud-dancer pt-4">
          {error && (
            <div className="mb-3 bg-pink-accent/10 border border-pink-accent/40 rounded-xl p-4 text-text-dark">
              {error}
            </div>
          )}

          <button
            type="button"
            onClick={submit}
            disabled={saving}
            className={
              "w-full py-4 rounded-xl font-spartan font-semibold text-xl border-2 transition-colors " +
              (saving
                ? "opacity-50 border-text-dark/20"
                : "border-pink-accent bg-pink-accent text-white hover:bg-pink-accent/90")
            }
          >
            {saving ? "Adding…" : "Add"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

export default function CheckInClient({
  initialAuthed,
}: {
  initialAuthed: boolean;
}) {
  const [authed, setAuthed] = useState(initialAuthed);

  const [selectedDateISO, setSelectedDateISO] = useState(() => getZaTodayISO());
  const [selectedEvent, setSelectedEvent] = useState<CheckinEvent>(() =>
    defaultEventForDateISO(getZaTodayISO())
  );

  const [passcode, setPasscode] = useState("");
  const [showPasscode, setShowPasscode] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [authLoading, setAuthLoading] = useState(false);

  const handleEventChange = useCallback((nextEvent: CheckinEvent) => {
    setSelectedEvent(nextEvent);
    setSelectedDateISO((currentDateISO) =>
      nextEvent === KRISTEN_INTENSIVE_CHECKIN_EVENT
        ? KRISTEN_INTENSIVE_DATE_ISO
        : mostRecentDateForWeekday(weekdayForEvent(nextEvent), currentDateISO)
    );
  }, []);

  // Keep date/event selection for this browser tab (session).
  useEffect(() => {
    try {
      const ev = window.sessionStorage.getItem("checkin_selected_event");
      const dt = window.sessionStorage.getItem("checkin_selected_date");

      const hasValidDt = Boolean(dt && /^\d{4}-\d{2}-\d{2}$/.test(dt));
      if (hasValidDt) {
        setSelectedDateISO(dt as string);
      }

      if (ev && (CHECKIN_EVENT_OPTIONS as readonly string[]).includes(ev)) {
        setSelectedEvent(ev as CheckinEvent);
      } else if (hasValidDt) {
        setSelectedEvent(defaultEventForDateISO(dt as string));
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    try {
      window.sessionStorage.setItem("checkin_selected_event", selectedEvent);
      window.sessionStorage.setItem("checkin_selected_date", selectedDateISO);
    } catch {
      // ignore
    }
  }, [selectedEvent, selectedDateISO]);

  // If the date changes and the event is still the default for the previous date,
  // auto-pick the default event for the new date.
  const prevDateISORef = useRef<string>(selectedDateISO);
  useEffect(() => {

    const prev = prevDateISORef.current;
    if (prev === selectedDateISO) return;
    if (selectedEvent === "Strictly Social") {
      prevDateISORef.current = selectedDateISO;
      return;
    }

    const prevDefault = defaultEventForDateISO(prev);
    if (selectedEvent === prevDefault) {
      setSelectedEvent(defaultEventForDateISO(selectedDateISO));
    }

    prevDateISORef.current = selectedDateISO;
  }, [selectedDateISO, selectedEvent]);


  const [search, setSearch] = useState("");
  const [results, setResults] = useState<Member[]>([]);
  const [searchLoading, setSearchLoading] = useState(false);

  const [step1Mode, setStep1Mode] = useState<"search" | "checkedIn">("search");
  const [checkedInLoading, setCheckedInLoading] = useState(false);
  const [checkedInError, setCheckedInError] = useState<string | null>(null);
  const [checkedInItems, setCheckedInItems] = useState<
    {
      member_id: number;
      full_name: string;
      type: string;
      paid_via: string;
      paid_amount: number;
      comment: string;
      rowNumber: number;
    }[]
  >([]);
  const [bulkCandidates, setBulkCandidates] = useState<ThursdayBulkCandidate[]>([]);
  const [bulkSessionDates, setBulkSessionDates] = useState<string[]>([]);
  const [bulkSelectedIds, setBulkSelectedIds] = useState<number[]>([]);
  const [bulkPaidViaById, setBulkPaidViaById] = useState<
    Record<number, "Cash" | "Yoco">
  >({});
  const [bulkLoading, setBulkLoading] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkCheckingIn, setBulkCheckingIn] = useState(false);

  const [selected, setSelected] = useState<Member | null>(null);
  const [alreadyCheckedIn, setAlreadyCheckedIn] = useState(false);
  const [freeEntry, setFreeEntry] = useState<FreeEntryResponse | null>(null);
  const [freeEntryLoading, setFreeEntryLoading] = useState(false);

  const [costs, setCosts] = useState<CostsResponse | null>(null);
  const [costsError, setCostsError] = useState<string | null>(null);

  const [selectedType, setSelectedType] = useState<string | null>(null);
  const [selectedPaidVia, setSelectedPaidVia] = useState<"Cash" | "Yoco" | null>(
    null
  );

  const [comment, setComment] = useState("");

  // Volunteer / teaching credit since the member's last monthly purchase.
  const [sessionCredit, setSessionCredit] = useState<SessionCredit>(NO_CREDIT);
  // Spend earned credit on this entry (on by default).
  const [useRolloverCredit, setUseRolloverCredit] = useState(true);
  // A member (on a pass, or buying one) who is also the door volunteer tonight.
  const [monthlyVolunteer, setMonthlyVolunteer] = useState(false);
  // Volunteer / teacher tonight who also pays for the rest of the month.
  const [payRestOfMonth, setPayRestOfMonth] = useState(false);
  // Override of this month's session count on a monthly purchase.
  const [sessionOverrideOpen, setSessionOverrideOpen] = useState(false);
  const [sessionOverride, setSessionOverride] = useState("");
  const [sessionOverrideComment, setSessionOverrideComment] = useState("");
  // Someone has already checked in as the welcoming committee for this event/date.
  const [welcomingCommitteeTaken, setWelcomingCommitteeTaken] = useState(false);

  // "Pay for 2 people": one payment covers the selected member + a second member.
  const [payForTwo, setPayForTwo] = useState(false);
  const [partner, setPartner] = useState<Member | null>(null);
  const [partnerAlreadyCheckedIn, setPartnerAlreadyCheckedIn] = useState(false);
  // For a monthly pass for two: the second person's own credit, assigned sessions
  // later this month, and whether they already have a pass this month.
  const [partnerCredit, setPartnerCredit] = useState<SessionCredit>(NO_CREDIT);
  const [partnerUpcoming, setPartnerUpcoming] = useState(0);
  const [partnerHasPass, setPartnerHasPass] = useState(false);
  const [partnerSearch, setPartnerSearch] = useState("");
  const [partnerResults, setPartnerResults] = useState<Member[]>([]);
  const [partnerSearchLoading, setPartnerSearchLoading] = useState(false);

  const [checkingIn, setCheckingIn] = useState(false);
  const [banner, setBanner] = useState<{ kind: "ok" | "error"; text: string } | null>(
    null
  );

  const [addModalOpen, setAddModalOpen] = useState(false);

  const [ignoreFreeEntry, setIgnoreFreeEntry] = useState(false);

  const [overrideOpen, setOverrideOpen] = useState(false);
  const [overrideComment, setOverrideComment] = useState("");
  const [overrideAmount, setOverrideAmount] = useState("");
  const [overridePaidVia, setOverridePaidVia] = useState<"Cash" | "Yoco" | null>(null);
  const [overrideError, setOverrideError] = useState<string | null>(null);
  const [overriding, setOverriding] = useState(false);

  const [undoOpen, setUndoOpen] = useState(false);
  const [undoTarget, setUndoTarget] = useState<
    { member_id: number; full_name: string; rowNumber?: number } | null
  >(null);
  const [undoReason, setUndoReason] = useState("");
  const [undoError, setUndoError] = useState<string | null>(null);
  const [undoing, setUndoing] = useState(false);

  const searchAbortRef = useRef<AbortController | null>(null);
  const isBootcampMode = selectedEvent === "Bootcamp";
  const isThursdayEvent = selectedEvent.startsWith("Thursday");
  const isStrictlySocialEvent = selectedEvent === "Strictly Social";
  const isIntensiveEvent = selectedEvent === KRISTEN_INTENSIVE_CHECKIN_EVENT;
  const isSelectedLevel2 = useMemo(() => {
    if (!selected) return false;
    return isLevel2Member(selected.level);
  }, [selected]);

  // Check if member qualifies for Level 2 Tuesday discount
  const isLevel2TuesdayDiscount = useMemo(() => {
    if (!costs?.isTuesday) return false;
    return isSelectedLevel2;
  }, [costs?.isTuesday, isSelectedLevel2]);

  const typeOptions = useMemo(() => {
    if (isStrictlySocialEvent) {
      return [...STRICTLY_SOCIAL_TYPES];
    }
    // Thursday practice: only Practice
    if (isThursdayEvent) {
      return [...THURSDAY_TYPES];
    }
    // Level 2 Tuesday discount: only show Standard entry and Social only
    if (isLevel2TuesdayDiscount) {
      return ["Standard entry", "Social only"] as const;
    }
    // Only offer the entry types that apply to this member's record.
    const category = normalizePensionerStudent(selected?.pensionerStudent ?? "");
    const base =
      category === "pensioner"
        ? ["Pensioner", "Social only"]
        : category === "student"
          ? ["Student", "Social only"]
          : ["Standard entry", "Social only"];
    const monthlyType =
      category === "pensioner"
        ? "Pensioner monthly"
        : category === "student"
          ? "Student monthly"
          : "Monthly";
    return costs?.showMonthly ? [...base, monthlyType] : base;
  }, [
    costs?.showMonthly,
    isLevel2TuesdayDiscount,
    isThursdayEvent,
    isStrictlySocialEvent,
    selected?.pensionerStudent,
  ]);

  const isMondayEvent = selectedEvent.toLowerCase().includes("monday");
  const isMonthlySelected = Boolean(selectedType?.toLowerCase().includes("monthly"));
  const selectedBasePrice =
    selectedType && selectedType !== WELCOMING_TYPE ? (costs?.costs?.[selectedType] ?? 0) : 0;

  const effectiveFreeEntry = useMemo(() => {
    if (!freeEntry || ignoreFreeEntry) return null;
    return freeEntry;
  }, [freeEntry, ignoreFreeEntry]);

  // ---- Free-entry sessions (door volunteer / teacher) ---------------------------
  // Both roles work the same way (lib/sessionCredit.ts): free tonight, and each
  // session is worth one class off a monthly pass (monthly price / 4) or one whole
  // day entry. The API tells us tonight's role, the pass state and what is
  // assigned for later this month.
  const sessionRoleTonight: SessionRole | null =
    effectiveFreeEntry?.applies && freeEntry?.session_role ? freeEntry.session_role : null;
  const isDoorVolunteer = sessionRoleTonight === SESSION_ROLES.volunteer;
  const isWelcomingCommitteeMember = Boolean(
    freeEntry?.applies && freeEntry.session_role === SESSION_ROLES.volunteer
  );
  const onMonthlyPass = Boolean(effectiveFreeEntry?.applies && freeEntry?.on_monthly_pass);
  const isMonthlyFreeEntry = Boolean(
    effectiveFreeEntry?.applies &&
      String(effectiveFreeEntry.entry_type).toLowerCase().includes("monthly")
  );
  const includedRemaining = freeEntry?.included_sessions_remaining ?? 0;
  const upcomingSessions = useMemo(() => freeEntry?.upcoming_sessions ?? [], [freeEntry]);
  const isNewcomerTeacher = sessionRoleTonight === SESSION_ROLES.newcomerTeacher;

  // A member on a pass who walks in to do the door tonight.
  const monthlyVolunteerActive =
    monthlyVolunteer && isMonthlyFreeEntry && !welcomingCommitteeTaken && !sessionRoleTonight;

  // The member's own monthly type (pensioner / student / standard).
  const memberMonthlyType = useMemo(() => {
    const category = normalizePensionerStudent(selected?.pensionerStudent ?? "");
    return category === "pensioner"
      ? "Pensioner monthly"
      : category === "student"
        ? "Student monthly"
        : "Monthly";
  }, [selected?.pensionerStudent]);

  // A monthly pass being bought now, either from the paid options, or as "pay for
  // the rest of the month" on a volunteer / teaching night.
  const monthlyPurchase = useMemo((): { type: string; tonightRole: SessionRole | null } | null => {
    if (sessionRoleTonight && payRestOfMonth && !onMonthlyPass && isMondayEvent) {
      return { type: memberMonthlyType, tonightRole: sessionRoleTonight };
    }
    // Walk-in door volunteer who ticks "Also pay for the month".
    if (
      !effectiveFreeEntry?.applies &&
      selectedType === WELCOMING_TYPE &&
      payRestOfMonth &&
      isMondayEvent
    ) {
      return { type: memberMonthlyType, tonightRole: SESSION_ROLES.volunteer };
    }
    if (!effectiveFreeEntry?.applies && isMonthlySelected && selectedType) {
      const walkInVolunteer =
        monthlyVolunteer && !welcomingCommitteeTaken && !payForTwo && isMondayEvent;
      return {
        type: selectedType,
        tonightRole: walkInVolunteer ? SESSION_ROLES.volunteer : null,
      };
    }
    return null;
  }, [
    effectiveFreeEntry,
    isMondayEvent,
    isMonthlySelected,
    memberMonthlyType,
    monthlyVolunteer,
    onMonthlyPass,
    payForTwo,
    payRestOfMonth,
    selectedType,
    sessionRoleTonight,
    welcomingCommitteeTaken,
  ]);

  const earlierSessions = totalSessions(sessionCredit.earlierThisMonth);
  const tonightSessions = monthlyPurchase?.tonightRole ? 1 : 0;
  const computedThisMonthSessions = earlierSessions + tonightSessions + upcomingSessions.length;

  // Operator override of this month's session count (requires a comment).
  const overrideSessionsValue = Number(sessionOverride);
  const sessionOverrideActive =
    sessionOverrideOpen &&
    sessionOverride.trim() !== "" &&
    Number.isInteger(overrideSessionsValue) &&
    overrideSessionsValue >= 0;
  const thisMonthSessions = sessionOverrideActive
    ? Math.min(CLASSES_PER_MONTH, overrideSessionsValue)
    : computedThisMonthSessions;

  // Volunteers and teachers are different people, so one label covers the month.
  const sessionKind: SessionKind = monthlyPurchase?.tonightRole
    ? sessionKindOfRole(monthlyPurchase.tonightRole)
    : upcomingSessions[0]
      ? sessionKindOfRole(upcomingSessions[0].role)
      : sessionCredit.earlierThisMonth.teaching > 0 || sessionCredit.rollover.teaching > 0
        ? "teaching"
        : "volunteer";

  const monthlyPrice = monthlyPurchase ? (costs?.costs?.[monthlyPurchase.type] ?? 0) : 0;
  const monthlyBreakdown = useMemo(
    () =>
      monthlyPassPrice({
        monthlyPrice,
        credit: sessionCredit,
        thisMonthSessions,
        useCredit: useRolloverCredit && isMondayEvent,
      }),
    [monthlyPrice, sessionCredit, thisMonthSessions, useRolloverCredit, isMondayEvent]
  );
  // Sessions still to come that this price already pays for (no credit later).
  const includedSessions =
    monthlyPurchase && monthlyBreakdown.thisMonthSessions > 0
      ? Math.max(0, monthlyBreakdown.thisMonthSessions - earlierSessions - tonightSessions)
      : 0;

  // Day entries (Standard / Student / Pensioner) can be paid with rolled-over credit.
  const dayCreditEligible =
    !isMonthlySelected &&
    (selectedType === "Standard entry" ||
      selectedType === "Student" ||
      selectedType === "Pensioner") &&
    !payForTwo &&
    !isLevel2TuesdayDiscount &&
    isMondayEvent;
  const dayBreakdown = dayEntryPrice({
    dayPrice: selectedBasePrice,
    credit: sessionCredit,
    useCredit: useRolloverCredit && dayCreditEligible,
  });
  const dayCreditAvailable = dayCreditEligible
    ? dayEntryPrice({ dayPrice: selectedBasePrice, credit: sessionCredit, useCredit: true })
        .creditApplied
    : 0;

  // Show the "use credit" tick box when something could be taken off.
  const creditOnOffer = monthlyPurchase
    ? remainingRolloverSessions(sessionCredit, monthlyPrice / CLASSES_PER_MONTH) > 0 ||
      thisMonthSessions > 0 ||
      sessionCredit.paidEarlierThisMonth > 0
    : dayCreditAvailable > 0;

  // e.g. "2 volunteer sessions this month"
  const thisMonthSessionsText =
    thisMonthSessions > 0 ? `${describeSessions(thisMonthSessions, sessionKind)} this month` : "";
  const rolloverSessionsText = useMemo(() => {
    const n = totalSessions(sessionCredit.rollover);
    if (!n) return "";
    const kind: SessionKind = sessionCredit.rollover.teaching > 0 ? "teaching" : "volunteer";
    return `${describeSessions(n, kind)} on your last pass`;
  }, [sessionCredit]);

  // Comment written on a discounted purchase / entry.
  const creditNote = useMemo(() => {
    if (monthlyPurchase) {
      const parts: string[] = [];
      if (monthlyBreakdown.sessionDiscount > 0) {
        const from = [
          monthlyBreakdown.thisMonthSessions > 0 ? thisMonthSessionsText : "",
          monthlyBreakdown.rolloverSessions > 0 ? `${monthlyBreakdown.rolloverSessions} rolled over` : "",
        ]
          .filter(Boolean)
          .join(" + ");
        parts.push(`Session discount ${formatZar(monthlyBreakdown.sessionDiscount)} (${from})`);
      }
      if (monthlyBreakdown.paidEarlierDeduction > 0) {
        parts.push(`Less ${formatZar(monthlyBreakdown.paidEarlierDeduction)} already paid this month`);
      }
      if (sessionOverrideActive) {
        parts.push(
          `Sessions overridden: ${thisMonthSessions} (system said ${computedThisMonthSessions}) - ${sessionOverrideComment.trim()}`
        );
      }
      return parts.join(" - ");
    }
    if (dayBreakdown.creditApplied > 0) {
      return creditUsedNote(dayBreakdown.sessionsUsed, dayBreakdown.creditApplied);
    }
    return "";
  }, [
    computedThisMonthSessions,
    dayBreakdown,
    monthlyBreakdown,
    monthlyPurchase,
    sessionOverrideActive,
    sessionOverrideComment,
    thisMonthSessions,
    thisMonthSessionsText,
  ]);
  const creditApplied = monthlyPurchase
    ? monthlyBreakdown.sessionDiscount > 0 || monthlyBreakdown.paidEarlierDeduction > 0
    : dayBreakdown.creditApplied > 0;

  const payableAmount = useMemo(() => {
    if (monthlyPurchase) return monthlyBreakdown.payable;
    if (!selectedType) return 0;
    // Door volunteers get free entry.
    if (selectedType === WELCOMING_TYPE) return 0;
    // Level 2 Tuesday discount: R50 for all options
    if (isLevel2TuesdayDiscount) {
      return LEVEL_2_TUESDAY_PRICE;
    }
    const amount = costs?.costs?.[selectedType];
    if (typeof amount !== "number") return 0;
    return dayCreditEligible ? dayBreakdown.payable : amount;
  }, [
    costs,
    dayBreakdown,
    dayCreditEligible,
    isLevel2TuesdayDiscount,
    monthlyBreakdown,
    monthlyPurchase,
    selectedType,
  ]);

  const thursdayPracticeAmount = useMemo(() => {
    const amount = costs?.costs?.Practice;
    return typeof amount === "number" && amount > 0 ? amount : 50;
  }, [costs]);

  const freeEntryPaidAmount = useMemo(() => {
    if (!effectiveFreeEntry?.applies) return 0;
    const raw = Number(effectiveFreeEntry.paid_amount_override ?? 0);
    return Number.isFinite(raw) ? Math.max(0, raw) : 0;
  }, [effectiveFreeEntry]);

  const freeEntryNeedsPayment = Boolean(
    effectiveFreeEntry?.applies && !sessionRoleTonight && freeEntryPaidAmount > 0
  );

  const showMondayLevel2Warning = useMemo(() => {
    if (!selected || freeEntryLoading) return false;
    if (!selectedEvent.toLowerCase().includes("monday")) return false;
    if (selectedDateISO !== getZaTodayISO()) return false;
    if (isSelectedLevel2) return false;
    if (isWelcomingCommitteeMember) return false;
    return getZaMinutesSinceMidnight() < 19 * 60 + 15;
  }, [
    freeEntryLoading,
    isSelectedLevel2,
    isWelcomingCommitteeMember,
    selected,
    selectedDateISO,
    selectedEvent,
  ]);

  const canPayForTwo = Boolean(
    selected &&
      !effectiveFreeEntry?.applies &&
      selectedType &&
      selectedType !== WELCOMING_TYPE &&
      // A monthly pass can be bought for two even when the payer's own is covered.
      (payableAmount > 0 || (isMonthlySelected && !monthlyPurchase?.tonightRole))
  );
  const payForTwoActive = payForTwo && canPayForTwo;

  // The second person pays their own category's price (student / pensioner / standard)
  // when the payer is buying a day entry; for Practice / Social only it is the same.
  const partnerEntryType = useMemo(() => {
    if (!partner || !selectedType) return selectedType;
    if (isMonthlySelected) {
      const ps = normalizePensionerStudent(partner.pensionerStudent ?? "");
      return ps === "pensioner" ? "Pensioner monthly" : ps === "student" ? "Student monthly" : "Monthly";
    }
    if (!["Standard entry", "Student", "Pensioner"].includes(selectedType)) return selectedType;
    const ps = normalizePensionerStudent(partner.pensionerStudent ?? "");
    return ps === "pensioner" ? "Pensioner" : ps === "student" ? "Student" : "Standard entry";
  }, [partner, selectedType, isMonthlySelected]);

  // Monthly for two: the second person's pass gets their own volunteer / teaching
  // discount (sessions earlier this month + assigned later, rolled-over credit and
  // money already paid this month), worked out the same way as the payer's.
  const partnerMonthly = useMemo(() => {
    if (!partner || !isMonthlySelected || !partnerEntryType) return null;
    const earlier = totalSessions(partnerCredit.earlierThisMonth);
    const breakdown = monthlyPassPrice({
      monthlyPrice: costs?.costs?.[partnerEntryType] ?? 0,
      credit: partnerCredit,
      thisMonthSessions: earlier + partnerUpcoming,
      useCredit: useRolloverCredit && isMondayEvent,
    });
    const kind: SessionKind =
      partnerCredit.earlierThisMonth.teaching > 0 || partnerCredit.rollover.teaching > 0
        ? "teaching"
        : "volunteer";
    const parts: string[] = [];
    if (breakdown.sessionDiscount > 0) {
      const from = [
        breakdown.thisMonthSessions > 0
          ? `${describeSessions(breakdown.thisMonthSessions, kind)} this month`
          : "",
        breakdown.rolloverSessions > 0 ? `${breakdown.rolloverSessions} rolled over` : "",
      ]
        .filter(Boolean)
        .join(" + ");
      parts.push(`Session discount ${formatZar(breakdown.sessionDiscount)} (${from})`);
    }
    if (breakdown.paidEarlierDeduction > 0) {
      parts.push(`Less ${formatZar(breakdown.paidEarlierDeduction)} already paid this month`);
    }
    return {
      breakdown,
      note: parts.join(" - "),
      included: Math.max(0, breakdown.thisMonthSessions - earlier),
    };
  }, [
    costs,
    isMondayEvent,
    isMonthlySelected,
    partner,
    partnerCredit,
    partnerEntryType,
    partnerUpcoming,
    useRolloverCredit,
  ]);

  const partnerAmount = useMemo(() => {
    if (!partner || !partnerEntryType) return 0;
    if (partnerMonthly) return partnerMonthly.breakdown.payable;
    if (partnerEntryType === selectedType || isLevel2TuesdayDiscount) return payableAmount;
    const price = costs?.costs?.[partnerEntryType];
    return typeof price === "number" ? price : payableAmount;
  }, [partner, partnerEntryType, partnerMonthly, selectedType, isLevel2TuesdayDiscount, payableAmount, costs]);
  // Total taken in one payment; stays at the payer's own amount until the second
  // person has been chosen.
  const totalDue = payForTwoActive && partner ? payableAmount + partnerAmount : payableAmount;

  const checkinEnabled = useMemo(() => {
    if (!selected) return false;
    if (alreadyCheckedIn) return false;
    if (payForTwoActive && (!partner || partnerAlreadyCheckedIn)) return false;
    if (payForTwoActive && isMonthlySelected && partnerHasPass) return false;
    // An override of the session count must say why.
    if (monthlyPurchase && sessionOverrideOpen) {
      if (!sessionOverrideActive || !sessionOverrideComment.trim()) return false;
    }

    // Paying for the month on a volunteer / teaching night.
    if (monthlyPurchase && sessionRoleTonight) {
      return payableAmount === 0 || Boolean(selectedPaidVia);
    }

    if (effectiveFreeEntry?.applies) {
      if (freeEntryNeedsPayment) {
        return Boolean(selectedPaidVia);
      }
      return true;
    }

    // Free entries (door volunteer, an entry fully covered by credit) need no
    // payment method.
    return Boolean(selectedType && (selectedPaidVia || totalDue === 0));
  }, [
    alreadyCheckedIn,
    effectiveFreeEntry,
    freeEntryNeedsPayment,
    monthlyPurchase,
    partner,
    partnerAlreadyCheckedIn,
    partnerHasPass,
    isMonthlySelected,
    payForTwoActive,
    payableAmount,
    totalDue,
    selected,
    selectedPaidVia,
    selectedType,
    sessionOverrideActive,
    sessionOverrideComment,
    sessionOverrideOpen,
    sessionRoleTonight,
  ]);

  useEffect(() => {
    if (!authed) return;

    let cancelled = false;

    (async () => {
      setCostsError(null);
      try {
        const res = await fetchJson<CostsResponse>(
          `/api/check-in/costs?date=${encodeURIComponent(selectedDateISO)}`
        );
        if (cancelled) return;
        setCosts(res);
      } catch (e) {
        if (cancelled) return;
        setCostsError(e instanceof Error ? e.message : "Failed to load costs");
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [authed, selectedDateISO]);

  // Search for the second person when paying for 2
  useEffect(() => {
    if (!authed || !payForTwo || partner) return;

    const q = partnerSearch.trim();
    if (q.length < 3) {
      setPartnerResults([]);
      setPartnerSearchLoading(false);
      return;
    }

    setPartnerSearchLoading(true);
    let cancelled = false;
    const handle = window.setTimeout(async () => {
      try {
        const res = await fetchJson<{ results: Member[] }>(
          `/api/check-in/members?q=${encodeURIComponent(q)}&event=${encodeURIComponent(selectedEvent)}`
        );
        if (cancelled) return;
        setPartnerResults(
          res.results.filter((m) => m.member_id !== selected?.member_id)
        );
      } catch {
        if (!cancelled) setPartnerResults([]);
      } finally {
        if (!cancelled) setPartnerSearchLoading(false);
      }
    }, 200);

    return () => {
      cancelled = true;
      window.clearTimeout(handle);
    };
  }, [authed, payForTwo, partner, partnerSearch, selected?.member_id, selectedEvent]);

  async function choosePartner(member: Member) {
    setPartner(member);
    setPartnerSearch("");
    setPartnerResults([]);
    setPartnerAlreadyCheckedIn(false);
    setPartnerCredit(NO_CREDIT);
    setPartnerUpcoming(0);
    setPartnerHasPass(false);
    const qs = `member_id=${member.member_id}&date=${encodeURIComponent(selectedDateISO)}&event=${encodeURIComponent(selectedEvent)}`;
    try {
      const [res, free] = await Promise.all([
        fetchJson<{ alreadyCheckedIn: boolean; sessionCredit?: SessionCredit }>(
          `/api/check-in/already-checked-in?${qs}`
        ),
        fetchJson<FreeEntryResponse>(`/api/check-in/free-entry?${qs}`).catch(() => null),
      ]);
      setPartnerAlreadyCheckedIn(Boolean(res.alreadyCheckedIn));
      setPartnerCredit(res.sessionCredit ?? NO_CREDIT);
      setPartnerUpcoming(free?.upcoming_sessions?.length ?? 0);
      setPartnerHasPass(Boolean(free?.applies && free.on_monthly_pass));
    } catch {
      // Server re-validates on submit.
    }
  }

  function clearPayForTwo() {
    setPayForTwo(false);
    setPartner(null);
    setPartnerAlreadyCheckedIn(false);
    setPartnerCredit(NO_CREDIT);
    setPartnerUpcoming(0);
    setPartnerHasPass(false);
    setPartnerSearch("");
    setPartnerResults([]);
  }

  // Search members
  useEffect(() => {
    if (!authed) return;
    if (selected) return; // when a person is selected, keep list stable
    if (step1Mode !== "search") return;

    const q = search.trim();
    if (q.length < 3) {
      setResults([]);
      setSearchLoading(false);
      return;
    }

    setSearchLoading(true);

    const handle = window.setTimeout(async () => {
      try {
        searchAbortRef.current?.abort();
        const ac = new AbortController();
        searchAbortRef.current = ac;

        const res = await fetchJson<{ results: Member[] }>(
          `/api/check-in/members?q=${encodeURIComponent(q)}&event=${encodeURIComponent(selectedEvent)}`,
          { signal: ac.signal }
        );

        setResults(res.results);
      } catch (e) {
        if (e instanceof DOMException && e.name === "AbortError") return;
        setResults([]);
      } finally {
        setSearchLoading(false);
      }
    }, 200);

    return () => window.clearTimeout(handle);
  }, [authed, search, selected, step1Mode, selectedEvent]);

  const refreshCheckedInList = useCallback(async () => {
    setCheckedInError(null);
    setCheckedInLoading(true);
    try {
      const res = await fetchJson<{
        items: {
          member_id: number;
          full_name: string;
          type: string;
          paid_via: string;
          paid_amount: number;
          comment: string;
          rowNumber: number;
        }[];
      }>(
        `/api/check-in/checked-in-today?date=${encodeURIComponent(selectedDateISO)}&event=${encodeURIComponent(selectedEvent)}`
      );
      setCheckedInItems(res.items);
    } catch (e) {
      setCheckedInError(e instanceof Error ? e.message : "Failed to load");
      setCheckedInItems([]);
    } finally {
      setCheckedInLoading(false);
    }
  }, [selectedDateISO, selectedEvent]);

  const refreshThursdayBulkCandidates = useCallback(async () => {
    if (!authed || !isThursdayEvent) {
      setBulkCandidates([]);
      setBulkSessionDates([]);
      setBulkSelectedIds([]);
      setBulkPaidViaById({});
      setBulkError(null);
      return;
    }

    setBulkError(null);
    setBulkLoading(true);
    try {
      const res = await fetchJson<ThursdayBulkCandidatesResponse>(
        `/api/check-in/thursday-bulk-candidates?date=${encodeURIComponent(selectedDateISO)}&event=${encodeURIComponent(selectedEvent)}`
      );

      setBulkCandidates(res.candidates);
      setBulkSessionDates(res.session_dates);
      setBulkSelectedIds((prev) =>
        prev.filter((id) =>
          res.candidates.some(
            (candidate) => candidate.member_id === id && !candidate.already_checked_in
          )
        )
      );
      setBulkPaidViaById((prev) => {
        const next: Record<number, "Cash" | "Yoco"> = {};
        for (const candidate of res.candidates) {
          const existing = prev[candidate.member_id];
          if (existing) next[candidate.member_id] = existing;
        }
        return next;
      });
    } catch (e) {
      setBulkCandidates([]);
      setBulkSessionDates([]);
      setBulkSelectedIds([]);
      setBulkError(
        e instanceof Error ? e.message : "Failed to load bulk check-in candidates"
      );
    } finally {
      setBulkLoading(false);
    }
  }, [authed, isThursdayEvent, selectedDateISO, selectedEvent]);

  async function doBulkCheckIn() {
    if (!isThursdayEvent || bulkSelectedIds.length === 0) return;

    setBulkCheckingIn(true);
    setBulkError(null);
    setBanner(null);

    try {
      let successCount = 0;
      const failedMemberIds: number[] = [];

      for (const memberId of bulkSelectedIds) {
        const payload = {
          member_id: memberId,
          type: "Practice",
          paid_via: bulkPaidViaById[memberId] ?? "Yoco",
          paid_amount: thursdayPracticeAmount,
          comment: "",
          free_entry_reason: "",
          date: selectedDateISO,
          event: selectedEvent,
        };

        try {
          await fetchJson<{ ok: true }>("/api/check-in/attendance", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(payload),
          });
          successCount += 1;
        } catch {
          // Retry once for transient local-dev/network/sheet write contention.
          try {
            await fetchJson<{ ok: true }>("/api/check-in/attendance", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify(payload),
            });
            successCount += 1;
          } catch {
            failedMemberIds.push(memberId);
          }
        }
      }

      const failedCount = failedMemberIds.length;

      if (failedCount === 0) {
        setBanner({
          kind: "ok",
          text: `Bulk checked in ${successCount} people.`,
        });
      } else if (successCount > 0) {
        setBanner({
          kind: "ok",
          text: `Bulk checked in ${successCount} people. ${failedCount} failed.`,
        });
      } else {
        setBanner({
          kind: "error",
          text: "Bulk check-in failed for all selected people.",
        });
      }

      await refreshThursdayBulkCandidates();
    } catch (e) {
      setBanner({
        kind: "error",
        text: e instanceof Error ? e.message : "Bulk check-in failed",
      });
    } finally {
      setBulkCheckingIn(false);
    }
  }

  async function selectMember(member: Member) {
    setSelected(member);
    setAlreadyCheckedIn(false);
    setSearch("");
    setResults([]);

    setSelectedType(null);
    setSelectedPaidVia(null);
    setComment("");
    setWelcomingCommitteeTaken(false);
    setSessionCredit(NO_CREDIT);
    setUseRolloverCredit(true);
    setMonthlyVolunteer(false);
    setPayRestOfMonth(false);
    setSessionOverrideOpen(false);
    setSessionOverride("");
    setSessionOverrideComment("");
    clearPayForTwo();

    setIgnoreFreeEntry(false);
    setFreeEntry(null);
    setFreeEntryLoading(true);

    try {
      const [freeEntryRes, checkedRes] = await Promise.all([
        fetchJson<FreeEntryResponse>(
          `/api/check-in/free-entry?member_id=${member.member_id}&date=${encodeURIComponent(selectedDateISO)}&event=${encodeURIComponent(selectedEvent)}`
        ).catch(() => ({ applies: false, today: costs?.today ?? "" } as const)),
        fetchJson<{
          alreadyCheckedIn: boolean;
          welcomingCommitteeCheckedIn?: boolean;
          sessionCredit?: SessionCredit;
        }>(
          `/api/check-in/already-checked-in?member_id=${member.member_id}&date=${encodeURIComponent(selectedDateISO)}&event=${encodeURIComponent(selectedEvent)}`
        ).catch(() => ({
          alreadyCheckedIn: false,
          welcomingCommitteeCheckedIn: false,
          sessionCredit: undefined,
        })),
      ]);

      setFreeEntry(freeEntryRes);
      setAlreadyCheckedIn(Boolean(checkedRes.alreadyCheckedIn));
      setWelcomingCommitteeTaken(Boolean(checkedRes.welcomingCommitteeCheckedIn));
      setSessionCredit(checkedRes.sessionCredit ?? NO_CREDIT);
    } finally {
      setFreeEntryLoading(false);
    }
  }

  const resetToSearch = useCallback(() => {
    setSelected(null);
    setAlreadyCheckedIn(false);
    setFreeEntry(null);
    setSelectedType(null);
    setSelectedPaidVia(null);
    setComment("");
    setWelcomingCommitteeTaken(false);
    setSessionCredit(NO_CREDIT);
    setUseRolloverCredit(true);
    setMonthlyVolunteer(false);
    setPayRestOfMonth(false);
    setSessionOverrideOpen(false);
    setSessionOverride("");
    setSessionOverrideComment("");
    setPayForTwo(false);
    setPartner(null);
    setPartnerAlreadyCheckedIn(false);
    setPartnerSearch("");
    setPartnerResults([]);
    setIgnoreFreeEntry(false);
    setBanner(null);
    setSearch("");
    setResults([]);

    setStep1Mode("search");
    setCheckedInLoading(false);
    setCheckedInError(null);
    setCheckedInItems([]);
    setBulkCandidates([]);
    setBulkSessionDates([]);
    setBulkSelectedIds([]);
    setBulkPaidViaById({});
    setBulkLoading(false);
    setBulkError(null);
    setBulkCheckingIn(false);

      setOverrideOpen(false);
      setOverrideComment("");
      setOverrideAmount("");
      setOverridePaidVia(null);
      setOverrideError(null);
      setOverriding(false);

    setUndoOpen(false);
    setUndoTarget(null);
    setUndoReason("");
    setUndoError(null);
    setUndoing(false);
  }, []);

  // If the operator changes event/date, clear the current flow to avoid mixing contexts.
  useEffect(() => {
    if (!authed) return;
    resetToSearch();
  }, [authed, resetToSearch, selectedDateISO, selectedEvent]);

  useEffect(() => {
    if (!authed) return;
    if (!isThursdayEvent || selected || step1Mode !== "search") {
      setBulkCandidates([]);
      setBulkSessionDates([]);
      setBulkSelectedIds([]);
      setBulkPaidViaById({});
      setBulkLoading(false);
      setBulkError(null);
      return;
    }
    void refreshThursdayBulkCandidates();
  }, [
    authed,
    isThursdayEvent,
    refreshThursdayBulkCandidates,
    selected,
    step1Mode,
  ]);

  const renderTypeButton = (t: string) => {
                    // For Level 2 Tuesday, show fixed R50 price
                    const displayPrice = isLevel2TuesdayDiscount
                      ? LEVEL_2_TUESDAY_PRICE
                      : (costs?.costs?.[t] ?? 0);
                    const typeLabel =
                      isStrictlySocialEvent && t === "Social only" ? "Social R50" : t;
                    return (
                      <PillButton
                        key={t}
                        selected={selectedType === t}
                        onClick={() => {
                          setSelectedType(t);
                          setPayRestOfMonth(false);
                          // the volunteer / teaching discount is always on to start with
                          setUseRolloverCredit(true);
                        }}
                        disabled={!costs}
                      >
                        <div className="flex items-center justify-between gap-3">
                          <div>{typeLabel}</div>
                          <div className="font-semibold text-text-dark/70">
                            {costs ? formatZar(displayPrice) : ""}
                          </div>
                        </div>
                      </PillButton>
                    );
  };

  // Amount for a monthly pass being bought now, with the session discount, the
  // "use credit" tick box and an override for this month's session count.
  const renderMonthlyPurchasePanel = () => (
    <div>
      <div className="text-text-dark/70 text-sm">
        Amount{payForTwoActive && partner ? " (2 people)" : ` (${monthlyPurchase?.type})`}
      </div>
      <div className="font-spartan font-semibold text-3xl">{formatZar(totalDue)}</div>
      {payForTwoActive && partner && (
        <div className="text-text-dark/70 text-sm">
          {selected?.first_name} {formatZar(payableAmount)} ({monthlyPurchase?.type}) +{" "}
          {partner.first_name} {formatZar(partnerAmount)} ({partnerEntryType})
          {partnerMonthly?.note ? ` — ${partner.first_name}: ${partnerMonthly.note}` : ""}
        </div>
      )}
      {useRolloverCredit && (thisMonthSessionsText || monthlyBreakdown.rolloverSessions > 0) && (
        <div className="text-sm text-text-dark/80 mt-1">
          {[
            thisMonthSessionsText,
            monthlyBreakdown.rolloverSessions > 0 ? rolloverSessionsText : "",
          ]
            .filter(Boolean)
            .join(" + ")}
          {monthlyBreakdown.sessionDiscount > 0
            ? ` (−${formatZar(monthlyBreakdown.sessionDiscount)})`
            : ""}
        </div>
      )}
      {creditOnOffer && (
        <label className="mt-2 flex items-start gap-2 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 h-4 w-4"
            checked={useRolloverCredit}
            onChange={(e) => setUseRolloverCredit(e.target.checked)}
          />
          <span>
            Apply volunteer / teaching discount
            {sessionCredit.paidEarlierThisMonth > 0
              ? ` (less ${formatZar(Math.min(sessionCredit.paidEarlierThisMonth, monthlyPrice))} already paid this month)`
              : ""}
          </span>
        </label>
      )}
      <div className="mt-2">
        <button
          type="button"
          onClick={() => {
            setSessionOverrideOpen((v) => !v);
            setSessionOverride(String(computedThisMonthSessions));
            setSessionOverrideComment("");
          }}
          className="text-sm underline text-text-dark/70 hover:text-text-dark font-semibold"
        >
          {sessionOverrideOpen ? "Cancel session override" : "Number of sessions wrong? Override"}
        </button>
        {sessionOverrideOpen && (
          <div className="mt-2 space-y-2 rounded-xl border border-text-dark/10 p-3">
            <label className="block text-sm">
              <div className="font-semibold">
                {sessionKind === "teaching" ? "Teaching slots" : "Volunteer sessions"} this
                month (system says {computedThisMonthSessions})
              </div>
              <input
                type="number"
                inputMode="numeric"
                min={0}
                max={CLASSES_PER_MONTH}
                step={1}
                value={sessionOverride}
                onChange={(e) => setSessionOverride(e.target.value)}
                className="mt-1 w-24 px-3 py-2 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
              />
            </label>
            <label className="block text-sm">
              <div className="font-semibold">Reason (required)</div>
              <textarea
                value={sessionOverrideComment}
                onChange={(e) => setSessionOverrideComment(e.target.value)}
                className="mt-1 w-full px-3 py-2 rounded-xl border-2 border-text-dark/20 bg-white"
                rows={2}
                placeholder="e.g. swapped door duty with someone"
              />
            </label>
          </div>
        )}
      </div>
    </div>
  );

  const renderPaymentButtons = () => (
    <div className="flex gap-3 flex-wrap">
      <PillButton selected={selectedPaidVia === "Cash"} onClick={() => setSelectedPaidVia("Cash")}>
        Cash
      </PillButton>
      <PillButton selected={selectedPaidVia === "Yoco"} onClick={() => setSelectedPaidVia("Yoco")}>
        Yoco
      </PillButton>
    </div>
  );

  async function doCheckIn() {
    if (!selected || !checkinEnabled) return;

    setBanner(null);
    setCheckingIn(true);
    try {
      const notes = (...parts: string[]) => parts.map((x) => x.trim()).filter(Boolean).join(" - ");
      // Any monthly purchase: tonight's session (if any) is written first by the API,
      // and sessions still to come that the price includes are recorded on it.
      const monthlyFields = monthlyPurchase
        ? {
            ...(monthlyPurchase.tonightRole ? { tonight_session: monthlyPurchase.tonightRole } : {}),
            ...(includedSessions > 0 ? { included_sessions: includedSessions } : {}),
          }
        : {};

      const payloadBase = monthlyVolunteerActive
        ? {
            // On a pass and doing the door tonight: still free, and the session either
            // was already in the pass price or rolls over as credit.
            member_id: selected.member_id,
            type: WELCOMING_TYPE,
            paid_via: "",
            paid_amount: 0,
            comment: notes(comment, "On monthly pass, welcoming committee"),
            free_entry_reason: sessionReason(SESSION_ROLES.volunteer, {
              onMonthlyPass: true,
              includedRemaining,
            }),
          }
        : monthlyPurchase && sessionRoleTonight
        ? {
            // Volunteer / teacher tonight, paying for the rest of the month.
            member_id: selected.member_id,
            type: monthlyPurchase.type,
            paid_via: payableAmount > 0 ? (selectedPaidVia ?? "") : "",
            paid_amount: payableAmount,
            comment: notes(comment, creditNote),
            free_entry_reason: creditApplied ? CREDIT_USED_REASON : "",
            ...monthlyFields,
          }
        : effectiveFreeEntry?.applies
        ? {
            // Free entry (incl. door volunteer / teacher). The API has already worked
            // out the reason, including whether a session on a pass rolls over.
            member_id: selected.member_id,
            type:
              effectiveFreeEntry.entry_type ||
              (isDoorVolunteer ? WELCOMING_TYPE : "Free Entry"),
            paid_via: freeEntryNeedsPayment ? (selectedPaidVia ?? "") : "",
            paid_amount: freeEntryNeedsPayment ? freeEntryPaidAmount : 0,
            comment: comment.trim(),
            free_entry_reason: effectiveFreeEntry.reason ?? "",
          }
        : {
            member_id: selected.member_id,
            type: monthlyPurchase ? monthlyPurchase.type : selectedType,
            paid_via: totalDue === 0 ? "" : selectedPaidVia,
            paid_amount: payableAmount,
            comment: notes(comment, creditNote),
            // Whenever credit is applied (day entry or monthly purchase) the reason is
            // the fixed value "rollover_credit"; the details are in the notes.
            free_entry_reason:
              selectedType === WELCOMING_TYPE && !monthlyPurchase
                ? SESSION_ROLES.volunteer
                : creditApplied
                  ? CREDIT_USED_REASON
                  : "",
            ...(payForTwoActive && partner
              ? {
                  paid_for_member_id: partner.member_id,
                  partner_amount: partnerAmount,
                  partner_type: partnerEntryType,
                  ...(partnerMonthly
                    ? {
                        partner_comment: partnerMonthly.note,
                        partner_free_entry_reason:
                          partnerMonthly.breakdown.sessionDiscount > 0 ||
                          partnerMonthly.breakdown.paidEarlierDeduction > 0
                            ? CREDIT_USED_REASON
                            : "",
                        partner_included_sessions: partnerMonthly.included,
                      }
                    : {}),
                }
              : {}),
            ...monthlyFields,
          };

      const payload = {
        ...payloadBase,
        date: selectedDateISO,
        event: selectedEvent,
      };

      await fetchJson<{ ok: true }>("/api/check-in/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      setBanner({ kind: "ok", text: "Checked in successfully." });
      window.setTimeout(() => resetToSearch(), 900);
    } catch (e) {
      setBanner({
        kind: "error",
        text: e instanceof Error ? e.message : "Failed to check in",
      });
    } finally {
      setCheckingIn(false);
    }
  }

  async function submitPasscode() {
    setAuthError(null);
    setAuthLoading(true);
    try {
      await fetchJson<{ ok: true }>("/api/check-in/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ passcode }),
      });
      setAuthed(true);
      setPasscode("");
      setShowPasscode(false);
    } catch {
      setAuthError("Incorrect passcode.");
    } finally {
      setAuthLoading(false);
    }
  }

  async function logout() {
    try {
      await fetchJson<{ ok: true }>("/api/check-in/logout", { method: "POST" });
    } catch {
      // ignore
    }

    setAuthed(false);
    setPasscode("");
    setShowPasscode(false);
    setAuthError(null);
    setBanner(null);
    setCosts(null);
    setCostsError(null);
    setAddModalOpen(false);
    resetToSearch();
  }

  async function doOverrideCheckIn() {
    if (!selected) return;

    setOverrideError(null);

    const comment = overrideComment.trim();
    if (!comment) {
      setOverrideError("Comment is required for an override check-in.");
      return;
    }

    const amountRaw = overrideAmount.trim();
    const amount = amountRaw ? Number(amountRaw) : 0;
    if (amountRaw && !Number.isFinite(amount)) {
      setOverrideError("Amount must be a number.");
      return;
    }

    // Require payment method if amount > 0
    if (amount > 0 && !overridePaidVia) {
      setOverrideError("Please select Cash or Yoco for the payment method.");
      return;
    }

    setOverriding(true);
    try {
      await fetchJson<{ ok: true }>("/api/check-in/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          member_id: selected.member_id,
          type: "Override",
          paid_via: overridePaidVia ?? "",
          paid_amount: amount,
          comment,
          date: selectedDateISO,
          event: selectedEvent,
        }),
      });

      setBanner({ kind: "ok", text: "Checked in successfully (override)." });
      setOverrideOpen(false);
      setOverrideComment("");
      setOverrideAmount("");
      setOverridePaidVia(null);
      window.setTimeout(() => resetToSearch(), 900);
    } catch (e) {
      setOverrideError(e instanceof Error ? e.message : "Override failed");
    } finally {
      setOverriding(false);
    }
  }

  function openUndoModal(target: {
    member_id: number;
    full_name: string;
    rowNumber?: number;
  }) {
    setUndoTarget(target);
    setUndoReason("");
    setUndoError(null);
    setUndoOpen(true);
  }

  async function submitUndo() {
    if (!undoTarget) return;

    setUndoError(null);
    const reason = undoReason.trim();
    if (!reason) {
      setUndoError("Reason is required.");
      return;
    }

    setUndoing(true);
    try {
      await fetchJson<{ ok: true }>("/api/check-in/revert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          member_id: undoTarget.member_id,
          date: selectedDateISO,
          event: selectedEvent,
          revert_reason: reason,
          rowNumber: undoTarget.rowNumber,
        }),
      });

      setBanner({ kind: "ok", text: "Check-in undone." });
      setUndoOpen(false);
      setUndoTarget(null);
      setUndoReason("");

      if (selected?.member_id === undoTarget.member_id) {
        setAlreadyCheckedIn(false);
      }

      if (step1Mode === "checkedIn") {
        await refreshCheckedInList();
      }
    } catch (e) {
      setUndoError(e instanceof Error ? e.message : "Undo failed");
    } finally {
      setUndoing(false);
    }
  }

  if (!authed) {
    return (
      <main className="min-h-screen flex items-center justify-center px-[5%] py-10">
        <div className="w-full max-w-[520px] bg-white/70 border border-text-dark/10 rounded-2xl p-6 shadow-lg">
          <div className="flex flex-col items-center text-center mb-6">
            <Image
              src="/images/WCS CT Logo black.png"
              alt="WCS Cape Town"
              width={320}
              height={80}
              priority
              className="h-20 w-auto"
            />
            <div className="font-spartan font-bold text-pink-accent mt-2">
              Backend
            </div>
          </div>

          <h1 className="font-spartan font-semibold text-2xl mb-2">Log in</h1>
          <p className="text-text-dark/70 mb-6">Log in to Check-in portal</p>

          <div className="grid grid-cols-1 gap-4 mb-4">
            <label className="space-y-2 block">
              <div className="font-semibold">Event</div>
              <select
                value={selectedEvent}
                onChange={(e) => handleEventChange(e.target.value as CheckinEvent)}

                className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
              >
                {CHECKIN_EVENT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-2 block">
              <div className="font-semibold">Date</div>
              <input
                type="date"
                value={selectedDateISO}
                onChange={(e) => setSelectedDateISO(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
              />
            </label>
          </div>

          <label className="space-y-2 block mb-4">
            <div className="font-semibold">Passcode</div>
            <input
              type={showPasscode ? "text" : "password"}
              value={passcode}
              onChange={(e) => setPasscode(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg"
            />
          </label>

          <label className="flex items-center gap-3 mb-4 text-text-dark/80">
            <input
              type="checkbox"
              checked={showPasscode}
              onChange={(e) => setShowPasscode(e.target.checked)}
            />
            Show passcode
          </label>

          {authError && (
            <div className="mb-4 bg-pink-accent/10 border border-pink-accent/40 rounded-xl p-4">
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={submitPasscode}
            disabled={authLoading || !passcode || !selectedDateISO || !selectedEvent}
            className={
              "w-full py-4 rounded-xl font-spartan font-semibold text-xl border-2 transition-colors " +
              (authLoading || !passcode || !selectedDateISO || !selectedEvent
                ? "opacity-50 border-text-dark/20"
                : "border-pink-accent bg-pink-accent text-white hover:bg-pink-accent/90")
            }
          >
            {authLoading ? "Checking…" : "Enter"}
          </button>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen px-[5%] py-5">
      <div className="max-w-[980px] mx-auto">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h1 className="font-spartan font-semibold text-3xl">WCS Cape Town Check-in Portal</h1>
            <div className="text-text-dark/70">
              {selectedEvent} • {costs?.today ?? selectedDateISO}
            </div>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/admin"
              className="px-4 py-3 rounded-xl border-2 border-text-dark/20 bg-white text-text-dark font-semibold"
            >
              Admin Portal
            </Link>
            {!selected && !addModalOpen && (
              <button
                type="button"
                onClick={logout}
                className="px-4 py-3 rounded-xl border-2 border-text-dark/20 bg-white text-text-dark font-semibold"
              >
                Logout
              </button>
            )}

            {selected && (
              <button
                type="button"
                onClick={resetToSearch}
                className="px-4 py-3 rounded-xl border-2 border-text-dark/20 bg-white text-text-dark font-semibold"
              >
                Go Back
              </button>
            )}
          </div>
        </div>

        <div className="bg-white/60 rounded-2xl border border-text-dark/10 p-4 mb-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="space-y-2 block">
              <div className="font-semibold">Event</div>
              <select
                value={selectedEvent}
                onChange={(e) => handleEventChange(e.target.value as CheckinEvent)}
                className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
              >
                {CHECKIN_EVENT_OPTIONS.map((opt) => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
            </label>

            <label className="space-y-2 block">
              <div className="font-semibold">Date</div>
              <input
                type="date"
                value={selectedDateISO}
                onChange={(e) => setSelectedDateISO(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
              />
            </label>
          </div>
        </div>
        {banner && (
          <div
            className={
              "mb-4 rounded-xl p-4 border " +
              (banner.kind === "ok"
                ? "bg-yellow-accent/20 border-yellow-accent"
                : "bg-pink-accent/10 border-pink-accent/40")
            }
          >
            <div className="font-semibold">{banner.text}</div>
          </div>
        )}

        {isIntensiveEvent && <KristenIntensivePanel />}

        {!selected && !isIntensiveEvent && (
          <div className="bg-white/60 rounded-2xl border border-text-dark/10 p-5 mb-4">
            <div className="flex items-center justify-between gap-3 flex-wrap mb-4">
              <div className="flex gap-3 flex-wrap">
                <button
                  type="button"
                  onClick={() => setStep1Mode("search")}
                  className={
                    "px-4 py-3 rounded-xl border-2 font-semibold " +
                    (step1Mode === "search"
                      ? "border-pink-accent bg-pink-accent/10"
                      : "border-text-dark/20 bg-white")
                  }
                >
                  Check in existing member
                </button>

                {!isBootcampMode && (
                  <button
                    type="button"
                    onClick={() => setAddModalOpen(true)}
                    className="px-4 py-3 rounded-xl border-2 border-purple-accent bg-purple-accent text-white font-semibold"
                  >
                    Add new person
                  </button>
                )}

                <button
                  type="button"
                  onClick={async () => {
                    setStep1Mode("checkedIn");
                    await refreshCheckedInList();
                  }}
                  className={
                    "px-4 py-3 rounded-xl border-2 font-semibold " +
                    (step1Mode === "checkedIn"
                      ? "border-pink-accent bg-pink-accent/10"
                      : "border-text-dark/20 bg-white")
                  }
                >
                  Who&apos;s checked in
                </button>
              </div>
            </div>

            {step1Mode === "search" && (
              <>
                <div className="min-w-[260px] flex-1">
                  <div className="font-semibold mb-2">Step 1 — Search person</div>
                  <input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Type a name…"
                    className="w-full px-4 py-4 rounded-xl border-2 border-text-dark/20 text-xl bg-white"
                    autoCapitalize="words"
                  />
                  <div className="text-sm text-text-dark/70 mt-2">
                    After 3 letters, you will see matches.
                  </div>
                </div>

                {(searchLoading || search.trim().length >= 3) && (
                  <div className="mt-4">
                    <div className="font-semibold mb-2">
                      {searchLoading ? "Searching…" : "Select a person"}
                    </div>
                    <div className="grid grid-cols-1 gap-3">
                      {results.map((m) => (
                        <PillButton
                          key={m.member_id}
                          onClick={() => selectMember(m)}
                        >
                          {m.full_name}
                        </PillButton>
                      ))}
                      {!searchLoading &&
                        results.length === 0 &&
                        search.trim().length >= 3 && (
                          <div className="text-text-dark/70">
                            {isBootcampMode
                              ? "No one registered by that name."
                              : "No matches. Use “Add new person”."}
                          </div>
                        )}
                    </div>
                  </div>
                )}

                {isThursdayEvent && (
                  <div className="mt-6 rounded-2xl border-2 border-purple-accent/25 bg-purple-accent/5 p-4">
                    <div className="font-semibold mb-1">
                      Bulk check-in — previous 3 Thursday practice sessions
                    </div>
                    <div className="text-sm text-text-dark/70 mb-3">
                      Select multiple people at once. Payment defaults to Yoco (R{thursdayPracticeAmount}) and can be changed to Cash per person.
                    </div>

                    {bulkSessionDates.length > 0 && (
                      <div className="text-xs text-text-dark/60 mb-3">
                        Sessions used: {bulkSessionDates.join(", ")}
                      </div>
                    )}

                    {bulkLoading && <div className="text-text-dark/70">Loading candidates…</div>}

                    {bulkError && (
                      <div className="mb-3 bg-pink-accent/10 border border-pink-accent/40 rounded-xl p-3 text-sm">
                        {bulkError}
                      </div>
                    )}

                    {!bulkLoading && !bulkError && bulkCandidates.length === 0 && (
                      <div className="text-text-dark/70 text-sm">
                        No recent Thursday practice attendees found.
                      </div>
                    )}

                    {!bulkLoading && bulkCandidates.length > 0 && (
                      <>
                        <div className="flex flex-wrap gap-2 mb-3">
                          <button
                            type="button"
                            onClick={() =>
                              setBulkSelectedIds(
                                bulkCandidates.map((c) => c.member_id)
                              )
                            }
                            className="px-3 py-2 rounded-lg border border-text-dark/20 bg-white text-sm font-semibold"
                          >
                            Select all
                          </button>
                          <button
                            type="button"
                            onClick={() => setBulkSelectedIds([])}
                            className="px-3 py-2 rounded-lg border border-text-dark/20 bg-white text-sm font-semibold"
                          >
                            Clear
                          </button>
                        </div>

                        <div className="grid grid-cols-1 gap-2">
                          {bulkCandidates.map((candidate) => {
                            const isSelected = bulkSelectedIds.includes(candidate.member_id);
                            const paidVia = bulkPaidViaById[candidate.member_id] ?? "Yoco";
                            return (
                              <div
                                key={candidate.member_id}
                                className="rounded-xl border border-text-dark/15 bg-white p-3"
                              >
                                <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
                                  <label className="flex items-start gap-3">
                                    <input
                                      type="checkbox"
                                      checked={isSelected}
                                      onChange={(e) => {
                                        setBulkSelectedIds((prev) => {
                                          if (e.target.checked) {
                                            return prev.includes(candidate.member_id)
                                              ? prev
                                              : [...prev, candidate.member_id];
                                          }
                                          return prev.filter((id) => id !== candidate.member_id);
                                        });
                                      }}
                                      className="mt-1"
                                    />
                                    <div>
                                      <div className="font-semibold">{candidate.full_name}</div>
                                    </div>
                                  </label>
                                  <div className="flex gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setBulkPaidViaById((prev) => ({
                                          ...prev,
                                          [candidate.member_id]: "Yoco",
                                        }))
                                      }
                                      className={
                                        "px-3 py-2 rounded-lg border text-sm font-semibold " +
                                        (paidVia === "Yoco"
                                          ? "border-pink-accent bg-pink-accent/10"
                                          : "border-text-dark/20 bg-white")
                                      }
                                    >
                                      Yoco
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setBulkPaidViaById((prev) => ({
                                          ...prev,
                                          [candidate.member_id]: "Cash",
                                        }))
                                      }
                                      className={
                                        "px-3 py-2 rounded-lg border text-sm font-semibold " +
                                        (paidVia === "Cash"
                                          ? "border-pink-accent bg-pink-accent/10"
                                          : "border-text-dark/20 bg-white")
                                      }
                                    >
                                      Cash
                                    </button>
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>

                        <button
                          type="button"
                          onClick={doBulkCheckIn}
                          disabled={bulkSelectedIds.length === 0 || bulkCheckingIn}
                          className={
                            "w-full mt-4 py-4 rounded-xl font-spartan font-semibold text-xl border-2 transition-colors " +
                            (bulkSelectedIds.length === 0 || bulkCheckingIn
                              ? "opacity-40 border-text-dark/20"
                              : "border-yellow-accent bg-yellow-accent text-text-dark hover:bg-yellow-accent/90")
                          }
                        >
                          {bulkCheckingIn
                            ? "Checking in selected…"
                            : `Bulk check in selected (${bulkSelectedIds.length})`}
                        </button>
                      </>
                    )}
                  </div>
                )}
              </>
            )}

            {step1Mode === "checkedIn" && (
              <div>
                <div className="font-semibold mb-2">
                  Who&apos;s checked in — {selectedEvent} • {selectedDateISO}
                </div>

                {checkedInLoading && (
                  <div className="text-text-dark/70">Loading…</div>
                )}

                {checkedInError && (
                  <div className="mb-3 bg-pink-accent/10 border border-pink-accent/40 rounded-xl p-4">
                    {checkedInError}
                  </div>
                )}

                {!checkedInLoading && !checkedInError && checkedInItems.length === 0 && (
                  <div className="text-text-dark/70">No one checked in yet.</div>
                )}

                <div className="grid grid-cols-1 gap-3">
                  {checkedInItems.map((i) => {
                    const typeLower = (i.type ?? "").toLowerCase();
                    const rowClass =
                      "bg-white rounded-xl border p-3 " +
                      (typeLower.includes("monthly")
                        ? "border-blue-500/40 bg-blue-500/5"
                        : typeLower.includes("teacher") || typeLower.includes("teach")
                          ? "border-purple-accent/40 bg-purple-accent/5"
                          : typeLower.includes("custom")
                            ? "border-orange-500/40 bg-orange-500/5"
                            : typeLower.includes("override")
                              ? "border-pink-accent/40 bg-pink-accent/5"
                              : typeLower.includes("free")
                                ? "border-yellow-accent bg-yellow-accent/10"
                                : "border-text-dark/10");

                    return (
                      <div key={i.rowNumber} className={rowClass}>
                        <div className="flex items-center justify-between gap-3">
                          <div className="font-semibold truncate min-w-0">{i.full_name}</div>
                          <div className="flex items-center gap-3">
                            <div className="text-sm text-text-dark/70 whitespace-nowrap">
                              <span className="font-semibold">{i.type}</span>
                              {i.paid_amount > 0 ? ` • ${formatZar(i.paid_amount)}` : ""}
                              {i.paid_via ? ` • ${i.paid_via}` : ""}
                            </div>
                            <button
                              type="button"
                              onClick={() =>
                                openUndoModal({
                                  member_id: i.member_id,
                                  full_name: i.full_name,
                                  rowNumber: i.rowNumber,
                                })
                              }
                              className="px-3 py-2 rounded-lg border border-text-dark/20 bg-white text-text-dark/70 hover:text-text-dark font-semibold"
                              title="Undo check in"
                              aria-label={`Undo check-in for ${i.full_name}`}
                            >
                              ↩︎
                            </button>
                          </div>
                        </div>
                        {i.comment && (
                          <div className="text-xs text-text-dark/60 mt-1 truncate">
                            Note: {i.comment}
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        {selected && (
          <div className="bg-white/60 rounded-2xl border border-text-dark/10 p-5 mb-4">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-text-dark/70 text-sm">Selected</div>
                <div className="font-spartan font-semibold text-3xl">
                  {selected.full_name}
                </div>
                {selected.level && (
                  <div className="text-text-dark/70 mt-1">{selected.level}</div>
                )}
                <div className="text-text-dark/70">
                  Role: {formatRole(selected.role)}
                </div>

                {alreadyCheckedIn && (
                  <div className="mt-3 bg-pink-accent/10 border border-pink-accent/40 rounded-xl px-4 py-3 font-semibold flex items-center justify-between gap-3">
                    <div>Member already checked in</div>
                    <button
                      type="button"
                      onClick={() =>
                        openUndoModal({
                          member_id: selected.member_id,
                          full_name: selected.full_name,
                        })
                      }
                      className="text-sm underline text-pink-accent hover:text-text-dark font-semibold whitespace-nowrap"
                    >
                      Undo check in
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setFreeEntry(null);
                  setSelectedType(null);
                  setSelectedPaidVia(null);
                }}
                className="px-4 py-3 rounded-xl border-2 border-text-dark/20 bg-white text-text-dark font-semibold"
              >
                Change
              </button>
            </div>

            {selected.level === "First timer" && (
              <div className="mt-4 bg-pink-accent/10 border-2 border-pink-accent/40 rounded-xl p-4">
                <div className="font-semibold text-pink-accent">First timer</div>
                <div className="text-text-dark/80">
                  Newcomers will be taken separately at the same time as Level 1.
                </div>
              </div>
            )}
          </div>
        )}

        {selected && (
          <div className="bg-white/60 rounded-2xl border border-text-dark/10 p-5">
            <div className="font-semibold mb-2">Step 2 — Entry rules & payment</div>

            {freeEntryLoading && <div className="text-text-dark/70">Loading…</div>}

            {showMondayLevel2Warning && (
              <div className="rounded-xl p-4 mb-4 border bg-orange-500/10 border-orange-500/40">
                <div className="font-semibold text-lg">Early arrival — marked as Level 1</div>
                <div className="mt-2 text-text-dark/80">
                  This member is marked as Level 1 and arrived before 19:15. Please check
                  they are here for Level 1. If they are here for Level 2, ask whether
                  they have teacher approval, as Level 2 approval is not yet recorded in
                  the system.
                </div>
              </div>
            )}

            {!freeEntryLoading && effectiveFreeEntry?.applies && (
              <div
                className={
                  "rounded-xl p-4 mb-4 border " +
                  (isDoorVolunteer
                    ? "bg-orange-500/10 border-orange-500/40"
                    : sessionRoleTonight
                      ? "bg-purple-accent/10 border-purple-accent/40"
                      : isMonthlyFreeEntry
                        ? "bg-blue-500/10 border-blue-500/40"
                        : "bg-yellow-accent/20 border-yellow-accent")
                }
              >
                <div className="font-semibold text-lg">
                  {isDoorVolunteer
                    ? "Free entry – welcoming committee"
                    : isNewcomerTeacher
                      ? "Free entry – teaching (newcomer teacher)"
                      : sessionRoleTonight
                        ? "Free entry – teaching"
                        : isMonthlyFreeEntry
                          ? "Free entry – monthly"
                          : "Free entry"}
                </div>
                <div className="mt-2 text-text-dark/80">
                  {isNewcomerTeacher
                    ? `First timers should go to ${selected?.first_name}.`
                    : isDoorVolunteer
                      ? "Door volunteer tonight."
                      : sessionRoleTonight
                        ? "Teaching tonight."
                        : effectiveFreeEntry.details}
                </div>
                {sessionRoleTonight && onMonthlyPass && (
                  <div className="mt-1 text-sm text-text-dark/70">
                    On a monthly pass:{" "}
                    {includedRemaining > 0
                      ? "this session is already included in this month's pass price."
                      : "this session rolls over as credit for the next entry or pass."}
                  </div>
                )}

                {sessionRoleTonight && !onMonthlyPass && isMondayEvent && costs?.showMonthly && (
                  <div className="mt-4 bg-white rounded-xl border border-text-dark/10 p-4">
                    <label className="flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 h-5 w-5"
                        checked={payRestOfMonth}
                        onChange={(e) => {
                          setPayRestOfMonth(e.target.checked);
                          setSelectedPaidVia(null);
                        }}
                      />
                      <div className="font-semibold">
                        Would you like to pay for the rest of the month?
                      </div>
                    </label>
                    {payRestOfMonth && (
                      <div className="mt-3 space-y-3">
                        {renderMonthlyPurchasePanel()}
                        {payableAmount > 0 && (
                          <div>
                            <div className="font-semibold mb-2">Payment method</div>
                            {renderPaymentButtons()}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {isMonthlyFreeEntry &&
                  !sessionRoleTonight &&
                  !welcomingCommitteeTaken &&
                  isMondayEvent && (
                    <label className="mt-4 flex items-start gap-3">
                      <input
                        type="checkbox"
                        className="mt-1 h-5 w-5"
                        checked={monthlyVolunteer}
                        onChange={(e) => setMonthlyVolunteer(e.target.checked)}
                      />
                      <div>
                        <div className="font-semibold">Door volunteer tonight</div>
                        <div className="text-sm text-text-dark/70">
                          {includedRemaining > 0
                            ? "Already included in this month's pass price."
                            : "Counts as one class off their next entry or pass."}
                        </div>
                      </div>
                    </label>
                  )}

                {freeEntryNeedsPayment && (
                  <div className="mt-4 bg-white rounded-xl border border-text-dark/10 p-4">
                    <div className="font-semibold mb-2">
                      Thursday combo amount due: {formatZar(freeEntryPaidAmount)}
                    </div>
                    <div className="font-semibold mb-2">Payment method</div>
                    {renderPaymentButtons()}
                  </div>
                )}
              </div>
            )}

            {!freeEntryLoading && freeEntry && (!freeEntry.applies || ignoreFreeEntry) && (
              <>
                {ignoreFreeEntry && freeEntry?.applies && (
                  <div className="mb-3 text-sm text-text-dark/70">
                    Free entry ignored — use paid entry instead.
                    <button
                      type="button"
                      onClick={() => setIgnoreFreeEntry(false)}
                      className="ml-2 underline font-semibold"
                    >
                      Use free entry
                    </button>
                  </div>
                )}


                {selected && normalizePensionerStudent(selected.pensionerStudent) && (
                  <div
                    className={
                      "mb-4 rounded-xl p-4 border font-semibold " +
                      (normalizePensionerStudent(selected.pensionerStudent) === "pensioner"
                        ? "bg-blue-500/10 border-blue-500/40"
                        : "bg-purple-accent/10 border-purple-accent/40")
                    }
                  >
                    Member record: {normalizePensionerStudent(selected.pensionerStudent)}
                  </div>
                )}

                {costsError && (
                  <div className="mb-4 bg-pink-accent/10 border border-pink-accent/40 rounded-xl p-4">
                    Could not load costs ({costsError}).
                  </div>
                )}

                {isLevel2TuesdayDiscount && (
                  <div className="mb-4 rounded-xl p-4 border bg-green-500/10 border-green-500/40">
                    <div className="font-semibold text-green-700">Level 2 Tuesday Discount</div>
                    <div className="text-sm text-text-dark/80">
                      Level 2 members pay only R{LEVEL_2_TUESDAY_PRICE} on Tuesdays (helping grow our Level 1s)
                    </div>
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mb-4">
                  <div className="flex flex-col gap-3">
                    {typeOptions
                      .filter((t) => !t.toLowerCase().includes("monthly"))
                      .map((t) => renderTypeButton(t))}
                  </div>
                  <div className="flex flex-col gap-3">
                    {typeOptions
                      .filter((t) => t.toLowerCase().includes("monthly"))
                      .map((t) => renderTypeButton(t))}
                  </div>
                </div>

                <div className="flex flex-col mb-4">
                  {selectedEvent.toLowerCase().includes("monday") && !welcomingCommitteeTaken && (
                    <PillButton
                      selected={selectedType === WELCOMING_TYPE}
                      onClick={() => {
                        setSelectedType(WELCOMING_TYPE);
                        setSelectedPaidVia(null);
                        setPayRestOfMonth(false);
                        clearPayForTwo();
                      }}
                      disabled={!costs}
                    >
                      <div className="flex items-center justify-between gap-3">
                        <div>Door volunteer (welcoming committee)</div>
                        <div className="font-semibold text-text-dark/70">Free</div>
                      </div>
                    </PillButton>
                  )}
                </div>

                {!(selectedType && totalDue === 0) && (
                  <div className="bg-white rounded-xl border border-text-dark/10 p-4 mb-4">
                    <div className="font-semibold mb-2">Payment method</div>
                    {renderPaymentButtons()}
                  </div>
                )}

                {selectedType && (
                  <div className="bg-white rounded-xl border border-text-dark/10 p-4">
                    <div>
                      {selectedType === WELCOMING_TYPE ? (
                        <div>
                          {!monthlyPurchase && (
                            <>
                              <div className="font-spartan font-semibold text-3xl">Free entry</div>
                              <div className="text-text-dark/70 text-sm">
                                Door volunteers get free entry tonight.
                              </div>
                            </>
                          )}
                          {costs?.showMonthly && isMondayEvent && (
                            <label className="mt-3 flex items-start gap-3">
                              <input
                                type="checkbox"
                                className="mt-1 h-5 w-5"
                                checked={payRestOfMonth}
                                onChange={(e) => {
                                  setPayRestOfMonth(e.target.checked);
                                  setUseRolloverCredit(true);
                                  setSelectedPaidVia(null);
                                }}
                              />
                              <div className="font-semibold">Also pay for the month</div>
                            </label>
                          )}
                          {monthlyPurchase && <div className="mt-3">{renderMonthlyPurchasePanel()}</div>}
                        </div>
                      ) : monthlyPurchase ? (
                        <>
                          {renderMonthlyPurchasePanel()}
                          {!welcomingCommitteeTaken && !payForTwo && isMondayEvent && (
                            <label className="mt-2 flex items-start gap-2 text-sm">
                              <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4"
                                checked={monthlyVolunteer}
                                onChange={(e) => setMonthlyVolunteer(e.target.checked)}
                              />
                              <span>Door volunteer tonight too (free tonight, counts off this pass)</span>
                            </label>
                          )}
                        </>
                      ) : (
                        <>
                          <div className="text-text-dark/70 text-sm">
                            Amount{payForTwoActive && partner ? " (2 people)" : ""}
                          </div>
                          <div className="font-spartan font-semibold text-3xl">
                            {formatZar(totalDue)}
                          </div>
                          {payForTwoActive && partner && (
                            <div className="text-text-dark/70 text-sm">
                              {selected?.first_name} {formatZar(payableAmount)} + {partner.first_name}{" "}
                              {formatZar(partnerAmount)}
                            </div>
                          )}
                          {dayCreditAvailable > 0 && !payForTwo && (
                            <label className="mt-2 flex items-start gap-2 text-sm">
                              <input
                                type="checkbox"
                                className="mt-0.5 h-4 w-4"
                                checked={useRolloverCredit}
                                onChange={(e) => setUseRolloverCredit(e.target.checked)}
                              />
                              <span>
                                Use credit from {rolloverSessionsText || "earlier sessions"} (
                                {formatZar(dayCreditAvailable)} off)
                              </span>
                            </label>
                          )}
                        </>
                      )}
                    </div>

                    {canPayForTwo && (
                      <div className="mt-4">
                        <label className="flex items-center gap-3 font-semibold">
                          <input
                            type="checkbox"
                            className="h-5 w-5"
                            checked={payForTwo}
                            onChange={(e) => {
                              if (e.target.checked) setPayForTwo(true);
                              else clearPayForTwo();
                            }}
                          />
                          Pay for 2 people
                        </label>

                        {payForTwo && (
                          <div className="mt-3 space-y-2">
                            <div className="text-sm text-text-dark/70">
                              {selected?.full_name} is paying. Select the other person:
                            </div>

                            {partner ? (
                              <div className="flex items-center justify-between gap-3 rounded-xl border-2 border-text-dark/20 px-4 py-3 bg-white">
                                <div>
                                  <div className="font-semibold">{partner.full_name}</div>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setPartner(null);
                                    setPartnerAlreadyCheckedIn(false);
                                  }}
                                  className="text-sm underline font-semibold text-text-dark/70"
                                >
                                  Change
                                </button>
                              </div>
                            ) : (
                              <>
                                <input
                                  value={partnerSearch}
                                  onChange={(e) => setPartnerSearch(e.target.value)}
                                  className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
                                  placeholder="Search by name (min 3 letters)…"
                                />
                                {partnerSearchLoading && (
                                  <div className="text-sm text-text-dark/70">Searching…</div>
                                )}
                                {partnerResults.length > 0 && (
                                  <div className="rounded-xl border border-text-dark/20 bg-white max-h-60 overflow-auto divide-y divide-text-dark/10">
                                    {partnerResults.map((m) => (
                                      <button
                                        key={m.member_id}
                                        type="button"
                                        onClick={() => void choosePartner(m)}
                                        className="w-full text-left px-4 py-3 hover:bg-yellow-accent/20"
                                      >
                                        <span className="font-semibold">{m.full_name}</span>
                                      </button>
                                    ))}
                                  </div>
                                )}
                              </>
                            )}

                            {partner && isMonthlySelected && partnerHasPass && (
                              <div className="text-pink-accent font-semibold">
                                {partner.full_name} already has a monthly pass this month.
                              </div>
                            )}
                            {partner && partnerAlreadyCheckedIn && (
                              <div className="text-pink-accent font-semibold">
                                {partner.full_name} is already checked in for this event.
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    <label className="block mt-4 space-y-2">
                      <div className="font-semibold">Comment (optional)</div>
                      <textarea
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
                        rows={2}
                        placeholder="Add a note for the team…"
                      />
                    </label>
                  </div>
                )}
              </>
            )}

            <div className="mt-5">
              {effectiveFreeEntry?.applies && (
                <label className="block mb-4 space-y-2">
                  <div className="font-semibold">Comment (optional)</div>
                  <textarea
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
                    rows={2}
                    placeholder="Add a note for the team…"
                  />
                </label>
              )}

              {!effectiveFreeEntry?.applies && !alreadyCheckedIn && (
                <div className="text-center text-pink-accent font-semibold mb-3">
                  Once payment is made, you may check in the person
                </div>
              )}

              <button
                type="button"
                onClick={doCheckIn}
                disabled={!checkinEnabled || checkingIn || freeEntryLoading}
                className={
                  "w-full py-5 rounded-2xl font-spartan font-semibold text-2xl border-2 transition-colors " +
                  (!checkinEnabled || checkingIn || freeEntryLoading
                    ? "opacity-40 border-text-dark/20"
                    : "border-yellow-accent bg-yellow-accent text-text-dark hover:bg-yellow-accent/90")
                }
              >
                {checkingIn ? "Checking in…" : "Check in"}
              </button>

              {effectiveFreeEntry?.applies && (
                <div className="mt-2 flex justify-end">
                  <button
                    type="button"
                    onClick={() => setIgnoreFreeEntry(true)}
                    className="text-sm underline text-text-dark/70 hover:text-text-dark font-semibold"
                  >
                    This is not correct
                  </button>
                </div>
              )}

              {!checkinEnabled && !freeEntryLoading && (
                <div className="mt-4">
                  <div className="text-sm text-text-dark/60 mb-2">
                    Only use override if something goes wrong.
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setOverrideError(null);
                      setOverrideOpen((v) => !v);
                    }}
                    className={
                      "w-full md:w-auto px-5 py-3 rounded-xl font-semibold border-2 transition-colors " +
                      (overrideOpen
                        ? "border-text-dark/30 bg-white text-text-dark"
                        : "border-text-dark/20 bg-white/50 text-text-dark/70 hover:text-text-dark")
                    }
                  >
                    {overrideOpen ? "Close override" : "Override check-in"}
                  </button>

                  {overrideOpen && (
                    <div className="mt-3 bg-white rounded-2xl border border-text-dark/10 p-4 max-w-[640px]">
                      <div className="font-spartan font-semibold text-lg mb-2">
                        Override check-in
                      </div>
                      <div className="text-text-dark/70 text-sm mb-4">
                        Above options does not apply to this person. Please describe the scenario below to check in the member with custom rules
                      </div>

                      <label className="space-y-2 block mb-4">
                        <div className="font-semibold">Amount (Optional)</div>
                        <input
                          value={overrideAmount}
                          onChange={(e) => setOverrideAmount(e.target.value)}
                          inputMode="decimal"
                          className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
                          placeholder="0"
                        />
                      </label>

                      <div className="mb-4">
                        <div className="font-semibold mb-2">Payment method (required if amount &gt; 0)</div>
                        <div className="flex gap-3 flex-wrap">
                          <PillButton
                            selected={overridePaidVia === "Cash"}
                            onClick={() =>
                              setOverridePaidVia((v) => (v === "Cash" ? null : "Cash"))
                            }
                          >
                            Cash
                          </PillButton>
                          <PillButton
                            selected={overridePaidVia === "Yoco"}
                            onClick={() =>
                              setOverridePaidVia((v) => (v === "Yoco" ? null : "Yoco"))
                            }
                          >
                            Yoco
                          </PillButton>
                        </div>
                      </div>

                      <label className="space-y-2 block mb-3">
                        <div className="font-semibold">Comment (required)</div>
                        <textarea
                          value={overrideComment}
                          onChange={(e) => setOverrideComment(e.target.value)}
                          className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
                          rows={3}
                        />
                      </label>

                      {overrideError && (
                        <div className="mb-3 bg-pink-accent/10 border border-pink-accent/40 rounded-xl p-4 text-text-dark">
                          {overrideError}
                        </div>
                      )}

                      <button
                        type="button"
                        onClick={doOverrideCheckIn}
                        disabled={overriding}
                        className={
                          "w-full md:w-auto px-6 py-4 rounded-xl font-spartan font-semibold text-lg border-2 transition-colors " +
                          (overriding
                            ? "opacity-50 border-text-dark/20"
                            : "border-pink-accent bg-pink-accent text-white hover:bg-pink-accent/90")
                        }
                      >
                        {overriding ? "Submitting…" : "Confirm override"}
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        <AddNewPersonForm
          open={addModalOpen}
          onClose={() => setAddModalOpen(false)}
          onCreated={(m) => selectMember(m)}
          dateISO={selectedDateISO}
          event={selectedEvent}
        />

        <Modal
          title="Undo check in"
          open={undoOpen}
          onClose={() => {
            setUndoOpen(false);
            setUndoTarget(null);
            setUndoReason("");
            setUndoError(null);
          }}
        >
          <div className="space-y-4">
            <div className="text-text-dark/80">
              Undo check-in for{" "}
              <span className="font-semibold">
                {undoTarget?.full_name ?? ""}
              </span>
              ?
            </div>

            <label className="space-y-2 block">
              <div className="font-semibold">Reason (required)</div>
              <textarea
                value={undoReason}
                onChange={(e) => setUndoReason(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border-2 border-text-dark/20 text-lg bg-white"
                rows={3}
              />
            </label>

            {undoError && (
              <div className="bg-pink-accent/10 border border-pink-accent/40 rounded-xl p-4 text-text-dark">
                {undoError}
              </div>
            )}

            <button
              type="button"
              onClick={submitUndo}
              disabled={undoing || !undoReason.trim()}
              className={
                "w-full py-4 rounded-xl font-spartan font-semibold text-xl border-2 transition-colors " +
                (undoing || !undoReason.trim()
                  ? "opacity-50 border-text-dark/20"
                  : "border-pink-accent bg-pink-accent text-white hover:bg-pink-accent/90")
              }
            >
              {undoing ? "Undoing…" : "Undo check in"}
            </button>
          </div>
        </Modal>
      </div>
    </main>
  );
}
