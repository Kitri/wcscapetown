import { NextResponse } from 'next/server';
import { BOOKED_STATUSES } from '@/lib/server/kristenIntensiveConfig';
import { readBookingRows } from '@/lib/server/kristenIntensiveBookings';

// Sheet columns: A=Timestamp B=Email C=First Name D=Surname E=Role F=Level G=OrderID H=Status I=payment_id

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }

  const data = (payload ?? {}) as Record<string, unknown>;

  const email = isNonEmptyString(data.email) ? data.email.trim().toLowerCase() : null;
  const firstName = isNonEmptyString(data.firstName) ? data.firstName.trim().toLowerCase() : null;
  const surname = isNonEmptyString(data.surname) ? data.surname.trim().toLowerCase() : null;

  if (!email && !(firstName && surname)) {
    return NextResponse.json(
      { error: 'Please provide an email address, or both first name and surname.' },
      { status: 400 }
    );
  }

  try {
    const rows = await readBookingRows();
    const dataRows = rows.slice(1); // skip header

    const matches = email
      ? dataRows.filter((row) => (row[1] ?? '').trim().toLowerCase() === email)
      : dataRows.filter(
          (row) =>
            (row[2] ?? '').trim().toLowerCase() === firstName &&
            (row[3] ?? '').trim().toLowerCase() === surname
        );

    if (matches.length === 0) {
      return NextResponse.json({ found: false });
    }

    // Someone may have an abandoned 'pending' row and a later 'paid' row — prefer the paid one.
    // Paid, teacher fund, and teacher fund + Yoco (once paid) all count as booked.
    const isBooked = (row: string[]) => BOOKED_STATUSES.has((row[7] ?? '').trim().toLowerCase());
    const paidMatch = matches.find(isBooked);
    const match = paidMatch ?? matches[matches.length - 1];

    return NextResponse.json({
      found: true,
      paid: Boolean(paidMatch),
      firstName: match[2] ?? '',
    });
  } catch (err) {
    console.error('Kristen intensive check registration error:', err);
    return NextResponse.json({ error: 'Failed to check registration. Please try again.' }, { status: 500 });
  }
}
