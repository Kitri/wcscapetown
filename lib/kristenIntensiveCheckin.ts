// Shared by the check-in portal and its API (safe to import on the client).
export const KRISTEN_INTENSIVE_CHECKIN_EVENT = "Kristen Intensive";
export const KRISTEN_INTENSIVE_DATE_ISO = "2026-12-16";

export type IntensiveMember = { member_id: number; full_name: string };

export type IntensiveWalkIn = IntensiveMember & { paid_via: string; amount: number };

export type IntensiveList = {
  attendees: IntensiveAttendee[];
  walkIns: IntensiveWalkIn[]; // checked in without being on the sign-up list
  priceRand: number; // what someone not on the list pays at the door
};

export type IntensiveAttendee = {
  row: number; // 1-based row on the Kristen Workshop tab
  orderId: string;
  firstName: string;
  surname: string;
  role: string;
  level: string;
  paidLabel: string;
  dueRand: number; // still to collect at the door, 0 when paid online / by teacher fund
  member: IntensiveMember | null;
  candidates: IntensiveMember[]; // possible members when there is no single match
  checkedIn: boolean;
};
