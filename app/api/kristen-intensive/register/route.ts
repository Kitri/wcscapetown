import { NextResponse } from 'next/server';
import { appendToSheet } from '@/lib/googleSheets';
import { logInfo, logError, logApiResponse } from '@/lib/blobLogger';
import { saveSwingStrongYocoResult } from '@/lib/db';
import {
  kristenIntensiveRange,
  KRISTEN_INTENSIVE_PRICE_CENTS,
  KRISTEN_INTENSIVE_YOCO_SOURCE,
  STATUS,
  getKristenIntensiveSheetId,
} from '@/lib/server/kristenIntensiveConfig';
import { sendIntensiveConfirmation } from '@/lib/server/kristenIntensiveEmail';
import { ALREADY_BOOKED_MESSAGE, findConfirmedBooking, readBookingRows } from '@/lib/server/kristenIntensiveBookings';
import { findCurrentTeacher, getTeacherFundBalanceCents } from '@/lib/server/teacherFund';
import { teacherFundCoverCents } from '@/lib/kristenIntensivePricing';

// Sheet columns: A=Timestamp B=Email C=First Name D=Surname E=Role F=Level G=OrderID H=Status
//                I=payment_id J=Teacher fund amount (R) K=Yoco amount (R)

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function generateOrderRef(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `KW-${timestamp}-${random}`;
}

const rands = (cents: number) => cents / 100;
const fmt = (cents: number) => `R${(cents / 100).toFixed(2).replace(/\.00$/, '')}`;

function logErr(message: string, ctx: Record<string, unknown>, err: unknown) {
  logError('kristen_intensive_register', message, ctx, err instanceof Error ? err : new Error(String(err))).catch(console.error);
}

export async function POST(request: Request) {
  let payload: unknown;
  try {
    payload = await request.json();
  } catch {
    return NextResponse.json({ error: 'Invalid request' }, { status: 400 });
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    return NextResponse.json({ error: 'Invalid request body' }, { status: 400 });
  }
  const data = payload as Record<string, unknown>;

  if (!isNonEmptyString(data.name)) {
    return NextResponse.json({ error: 'First name is required' }, { status: 400 });
  }
  if (!isNonEmptyString(data.surname)) {
    return NextResponse.json({ error: 'Surname is required' }, { status: 400 });
  }
  if (!isNonEmptyString(data.email)) {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 });
  }
  const email = data.email.trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    return NextResponse.json({ error: 'Invalid email address' }, { status: 400 });
  }

  const name = data.name.trim().slice(0, 100);
  const surname = data.surname.trim().slice(0, 100);
  const role = isNonEmptyString(data.role) ? data.role.trim().slice(0, 20) : '';
  const experience = isNonEmptyString(data.experience) ? data.experience.trim().slice(0, 20) : '';
  const timestamp = new Date().toISOString();
  const orderRef = generateOrderRef();
  const priceCents = KRISTEN_INTENSIVE_PRICE_CENTS;

  let sheetId: string;
  try {
    sheetId = getKristenIntensiveSheetId();
    kristenIntensiveRange(); // throws now if KRISTEN_WORKSHOP_TAB is missing
  } catch (err) {
    logErr('Configuration missing', { orderRef }, err);
    return NextResponse.json({ error: 'Booking is not configured. Please contact hello@wcscapetown.co.za.' }, { status: 500 });
  }

  // ── Already booked? (any confirmed booking for this email + first name + surname) ──
  try {
    const rows = await readBookingRows();
    if (findConfirmedBooking(rows, email, name, surname)) {
      return NextResponse.json({ error: ALREADY_BOOKED_MESSAGE, alreadyBooked: true }, { status: 409 });
    }
  } catch (err) {
    logErr('Bookings sheet read failed', { orderRef }, err);
    return NextResponse.json({ error: "We couldn't check existing bookings right now. Please try again in a minute." }, { status: 500 });
  }

  // ── Teacher fund: how much of the price does it cover? ───────────────────────
  let fundCents = 0;
  if (data.teacherFund === true) {
    let balanceCents: number | null;
    try {
      const teacher = await findCurrentTeacher(email, name, surname);
      if (!teacher) {
        logInfo('kristen_intensive_register', 'Teacher fund refused: not a current teacher', { orderRef, email }).catch(console.error);
        return NextResponse.json({ error: "The teacher fund is only for current WCS CT teachers booking for themselves, and we couldn't match this email and name to the teachers list. Untick the box to pay normally, or email hello@wcscapetown.co.za." }, { status: 403 });
      }
      balanceCents = await getTeacherFundBalanceCents(teacher.alias);
    } catch (err) {
      logErr('Teacher fund read failed', { orderRef }, err);
      return NextResponse.json({ error: "We couldn't check the teacher fund right now. Please try again in a minute." }, { status: 500 });
    }
    fundCents = teacherFundCoverCents(balanceCents);
    if (fundCents <= 0) {
      return NextResponse.json({ error: "There's no teacher fund balance available for you. Untick the box to pay normally, or email hello@wcscapetown.co.za." }, { status: 403 });
    }

    // The form shows the split before the teacher submits; refuse if it no longer matches.
    if (typeof data.expectedFundCents === 'number' && data.expectedFundCents !== fundCents) {
      return NextResponse.json({
        error: `Your teacher fund balance has changed: it now covers ${fmt(fundCents)}. Please check the amounts and submit again.`,
        balanceChanged: true,
        balanceCents,
      }, { status: 409 });
    }
  }
  const yocoCents = priceCents - fundCents;

  // ── Fully covered by the teacher fund: no Yoco ───────────────────────────────
  if (yocoCents === 0) {
    try {
      await appendToSheet(sheetId, kristenIntensiveRange(), [
        [timestamp, email, name, surname, role, experience, orderRef, STATUS.teacherFund, '', rands(fundCents), 0],
      ]);
    } catch (err) {
      logErr('Teacher fund sheet append failed', { orderRef }, err);
      return NextResponse.json({ error: 'Failed to save your booking. Please try again.' }, { status: 500 });
    }
    logInfo('kristen_intensive_register', 'Teacher fund booking', { orderRef, email, fundCents }).catch(console.error);
    await sendIntensiveConfirmation({ email, firstName: name, orderRef, fundCents, yocoCents: 0 }).catch((err) =>
      logErr('Confirmation email failed', { orderRef }, err)
    );
    return NextResponse.json({
      success: true,
      checkoutUrl: `/kristen-intensive/success?ref=${orderRef}&fund=${fundCents}`,
      reference: orderRef,
    });
  }

  // ── Yoco for the whole price, or for the remainder after the teacher fund ────
  if (!process.env.YOCO_CO_SECRET_KEY || !process.env.NEXT_PUBLIC_BASE_URL) {
    console.error('Missing YOCO_CO_SECRET_KEY or NEXT_PUBLIC_BASE_URL');
    return NextResponse.json({ error: 'Payment system not configured' }, { status: 500 });
  }

  logInfo('kristen_intensive_register', 'Registration started', { orderRef, email, fundCents, yocoCents }).catch(console.error);

  const status = fundCents > 0 ? STATUS.fundAndYocoPending : STATUS.pending;
  try {
    await appendToSheet(sheetId, kristenIntensiveRange(), [
      [timestamp, email, name, surname, role, experience, orderRef, status, '', rands(fundCents), rands(yocoCents)],
    ]);
  } catch (err) {
    // Without the row the payment webhook can't confirm the booking, so don't take payment.
    logErr('Sheet append failed', { orderRef }, err);
    return NextResponse.json({ error: 'Failed to save your booking. Please try again.' }, { status: 500 });
  }

  const baseUrl = process.env.NEXT_PUBLIC_BASE_URL;
  const fundParam = fundCents > 0 ? `&fund=${fundCents}` : '';
  const yocoBody = {
    amount: yocoCents,
    currency: 'ZAR',
    successUrl: `${baseUrl}/kristen-intensive/success?ref=${orderRef}${fundParam}`,
    cancelUrl: `${baseUrl}/kristen-intensive/cancelled?ref=${orderRef}`,
    failureUrl: `${baseUrl}/kristen-intensive/cancelled?ref=${orderRef}`,
    clientReferenceId: orderRef,
    metadata: {
      orderId: orderRef,
      customerEmail: email,
      source: KRISTEN_INTENSIVE_YOCO_SOURCE,
    },
    lineItems: [
      {
        displayName: 'Kristen Wallace Intensive',
        quantity: 1,
        pricingDetails: { price: yocoCents },
        description:
          fundCents > 0
            ? `WCS intensive with Kristen Wallace, 16 December 2026 (remainder after ${fmt(fundCents)} from the teacher fund)`
            : 'WCS intensive with Kristen Wallace — 16 December 2026, 15:00–17:00',
      },
    ],
  };

  const requestTimestamp = new Date();
  try {
    const yocoResponse = await fetch('https://payments.yoco.com/api/checkouts', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.YOCO_CO_SECRET_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(yocoBody),
    });
    const yocoData = await yocoResponse.json();

    logApiResponse('yoco', 'https://payments.yoco.com/api/checkouts', { ...yocoBody, metadata: { ...yocoBody.metadata } }, yocoResponse.status, yocoData).catch(console.error);

    if (!yocoResponse.ok) {
      logError('kristen_intensive_register', 'Yoco checkout failed', { orderRef, status: yocoResponse.status }).catch(console.error);
      return NextResponse.json({ error: 'Failed to create payment. Please try again.' }, { status: 500 });
    }

    const checkoutId: string = yocoData.id;
    saveSwingStrongYocoResult({
      requestTimestamp,
      requestAmount: yocoCents,
      responseStatus: yocoResponse.status,
      responseId: checkoutId,
      processingMode: yocoData.processingMode || null,
    }).catch((err) => logErr('DB yoco_api_results write failed', { orderRef }, err));

    logInfo('kristen_intensive_register', 'Checkout created', { orderRef, checkoutId }).catch(console.error);
    return NextResponse.json({ success: true, checkoutUrl: yocoData.redirectUrl, reference: orderRef });
  } catch (err) {
    logErr('Unexpected error', { orderRef }, err);
    return NextResponse.json({ error: 'Failed to process registration. Please try again.' }, { status: 500 });
  }
}
