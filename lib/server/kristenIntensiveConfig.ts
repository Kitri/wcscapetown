// Kristen Wallace intensive — 16 December 2026
// Registrations are written to the "Kristen Workshop" Google Sheet (shared with the service account).
// Columns: A=Timestamp B=Email C=First Name D=Surname E=Role F=Level G=OrderID H=Status I=payment_id

export const KRISTEN_INTENSIVE_SHEET_ID =
  process.env.SHEET_ID_KRISTEN_INTENSIVE ??
  "1wQUScAICNHSILVZ5nYFlF9ZEjJlo6VJB98cgO2wnGKk";

// Tab name in the sheet. Set KRISTEN_INTENSIVE_SHEET_TAB if the tab is renamed.
export const KRISTEN_INTENSIVE_SHEET_TAB =
  process.env.KRISTEN_INTENSIVE_SHEET_TAB ?? "Kristen Workshop";

export const KRISTEN_INTENSIVE_RANGE = `'${KRISTEN_INTENSIVE_SHEET_TAB}'!A:I`;

export const KRISTEN_INTENSIVE_PRICE_CENTS = 25000; // R250

export const KRISTEN_INTENSIVE_YOCO_SOURCE = "kristen_intensive";

// Teachers can book on the teacher fund instead of paying through Yoco.
// Only emails listed above "Archive" on the Teaching Roster's Teachers tab qualify
// (see lib/server/teacherEmails.ts), and only one teacher-fund booking per email.
// Sheet status (column H) for teacher-fund bookings. Counts as booked, like "paid".
export const KRISTEN_INTENSIVE_TEACHER_FUND_STATUS = "teacher_fund";

// Event details used in the confirmation email (keep in step with app/kristen-intensive/page.tsx).
export const KRISTEN_INTENSIVE_DETAILS = {
  title: "Kristen Wallace Intensive",
  date: "Wednesday, 16 December 2026",
  time: "15:00 – 17:00",
  venue: "Pinelands North Primary School, Cape Town (where we hold our Thursday practice)",
  price: "R250",
  bring: ["Dance shoes", "Comfortable clothes you can move in", "Water (it's mid-December!)"],
};
