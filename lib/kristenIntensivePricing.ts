// Shared by the booking form and the server so both compute the same split.

export const KRISTEN_INTENSIVE_PRICE_CENTS = 25000; // R250

// Yoco won't take very small card payments, so the Yoco part of a split is at least this.
export const MIN_YOCO_CENTS = 200; // R2

/**
 * How much of the price the teacher fund covers for this balance (cents).
 * The full price if the balance covers it; otherwise the balance, capped so the
 * Yoco remainder is never below MIN_YOCO_CENTS. 0 when there's no usable balance.
 */
export function teacherFundCoverCents(balanceCents: number | null): number {
  if (balanceCents === null || balanceCents <= 0) return 0;
  const price = KRISTEN_INTENSIVE_PRICE_CENTS;
  if (balanceCents >= price) return price;
  return Math.max(0, Math.min(balanceCents, price - MIN_YOCO_CENTS));
}
