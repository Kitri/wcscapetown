import { getSheetValues } from "@/lib/googleSheets";
import {
  BOOKED_STATUSES,
  kristenIntensiveRange,
  getKristenIntensiveSheetId,
} from "@/lib/server/kristenIntensiveConfig";

// Columns: A=Timestamp B=Email C=First Name D=Surname E=Role F=Level G=OrderID H=Status
//          I=payment_id J=Teacher fund amount (R) K=Yoco amount (R)

export const ALREADY_BOOKED_MESSAGE =
  "You're already booked for this intensive. Please check your email for your booking reference, or contact admin at hello@wcscapetown.co.za.";

const norm = (s: string | undefined) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");

export async function readBookingRows(): Promise<string[][]> {
  return getSheetValues(getKristenIntensiveSheetId(), kristenIntensiveRange());
}

/** A confirmed booking (paid / teacher fund / fund + Yoco paid) for this email + first name + surname. */
export function findConfirmedBooking(
  rows: string[][],
  email: string,
  firstName: string,
  surname: string
): string[] | null {
  const e = norm(email);
  const f = norm(firstName);
  const s = norm(surname);
  return (
    rows.find(
      (row) =>
        norm(row[1]) === e &&
        norm(row[2]) === f &&
        norm(row[3]) === s &&
        BOOKED_STATUSES.has(norm(row[7]))
    ) ?? null
  );
}
