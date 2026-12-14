import { NextResponse } from 'next/server';
import { KRISTEN_INTENSIVE_PRICE_CENTS } from '@/lib/server/kristenIntensiveConfig';
import { ALREADY_BOOKED_MESSAGE, findConfirmedBooking, readBookingRows } from '@/lib/server/kristenIntensiveBookings';
import { findCurrentTeacher, getTeacherFundBalanceCents } from '@/lib/server/teacherFund';

// Called by the booking form once email, first name and surname are filled in.
// Tells the form whether this person is already booked, and whether to offer the
// teacher fund (and with what balance). The register route checks everything again.
export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  const str = (v: unknown) => (typeof v === 'string' ? v : '');
  const email = str(body.email);
  const firstName = str(body.firstName);
  const surname = str(body.surname);
  if (!email.trim() || !firstName.trim() || !surname.trim()) {
    return NextResponse.json({ alreadyBooked: false, teacher: null });
  }

  try {
    const rows = await readBookingRows();
    if (findConfirmedBooking(rows, email, firstName, surname)) {
      return NextResponse.json({ alreadyBooked: true, message: ALREADY_BOOKED_MESSAGE, teacher: null });
    }

    const teacher = await findCurrentTeacher(email, firstName, surname);
    if (!teacher) return NextResponse.json({ alreadyBooked: false, teacher: null });

    const balanceCents = await getTeacherFundBalanceCents(teacher.alias);
    return NextResponse.json({
      alreadyBooked: false,
      teacher: {
        balanceCents, // null when the alias is not on the Teacher Fund tab
        priceCents: KRISTEN_INTENSIVE_PRICE_CENTS,
      },
    });
  } catch (err) {
    console.error('Kristen intensive lookup failed:', err);
    return NextResponse.json({ error: 'Lookup failed' }, { status: 500 });
  }
}
