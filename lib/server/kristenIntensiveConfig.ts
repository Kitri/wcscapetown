// Kristen Wallace intensive — 16 December 2026
import { requireEnv } from "@/lib/server/env";
import { range, tabs } from "@/lib/server/sheetTabs";

// Bookings go to the "Kristen Workshop" spreadsheet (shared with the service account),
// on the tab named by KRISTEN_WORKSHOP_TAB. Both come from the environment.
export function getKristenIntensiveSheetId(): string {
  return requireEnv("SHEET_ID_KRISTEN_INTENSIVE");
}


// Columns: A=Timestamp B=Email C=First Name D=Surname E=Role F=Level G=OrderID H=Status
//          I=payment_id J=Teacher fund amount (R) K=Yoco amount (R)
export function kristenIntensiveRange(cells = "A:K"): string {
  return range(tabs.kristenWorkshop(), cells);
}

export { KRISTEN_INTENSIVE_PRICE_CENTS } from "@/lib/kristenIntensivePricing";

export const KRISTEN_INTENSIVE_YOCO_SOURCE = "kristen_intensive";

// Status column (H) values.
export const STATUS = {
  pending: "pending", // Yoco checkout created, not paid yet
  paid: "paid", // fully paid via Yoco
  teacherFund: "teacher_fund", // fully covered by the teacher fund
  fundAndYocoPending: "teacher_fund_and_yoco_pending", // fund covers part, Yoco remainder not paid yet
  fundAndYocoPaid: "teacher_fund_and_yoco_paid", // fund covers part, Yoco remainder paid
} as const;

// A row with one of these statuses is a confirmed booking.
export const BOOKED_STATUSES: ReadonlySet<string> = new Set([
  STATUS.paid,
  STATUS.teacherFund,
  STATUS.fundAndYocoPaid,
]);

// Event details used in the confirmation email (keep in step with app/kristen-intensive/page.tsx).
export const KRISTEN_INTENSIVE_DETAILS = {
  title: "Kristen Wallace Intensive",
  date: "Wednesday, 16 December 2026",
  time: "15:00 – 17:00",
  venue: "Pinelands North Primary School, Cape Town (where we hold our Thursday practice)",
  price: "R250",
  bring: ["Dance shoes", "Comfortable clothes you can move in", "Water (it's mid-December!)"],
};
