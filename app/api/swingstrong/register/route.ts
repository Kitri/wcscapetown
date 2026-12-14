import { NextResponse } from 'next/server';
import { appendToSheet } from '@/lib/googleSheets';
import { logInfo, logError, logApiResponse } from '@/lib/blobLogger';
import { saveSwingStrongYocoResult } from '@/lib/db';

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function generateOrderRef(): string {
  const timestamp = Date.now().toString(36).toUpperCase();
  const random = Math.random().toString(36).substring(2, 6).toUpperCase();
  return `SS-${timestamp}-${random}`;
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

  // Validate required fields
  if (!isNonEmptyString(data.name)) {
    return NextResponse.json({ error: 'First name is required' }, { status: 400 });
  }
  if (!isNonEmptyString(data.surname)) {
    return NextResponse.json({ error: 'Surname is required' }, { status: 400 });
  }
  if (!isNonEmptyString(data.email)) {
    return NextResponse.json({ error: 'Email is required' }, { status: 400 });
  }

  const email = (data.email as string).trim().toLowerCase();
  if (!EMAIL_REGEX.test(email)) {
    return NextResponse.json({ error: 'Invalid email address' }, { status: 400 });
  }

  const name = (data.name as string).trim().slice(0, 100);
  const surname = (data.surname as string).trim().slice(0, 100);
  const role = isNonEmptyString(data.role) ? (data.role as string).trim() : '';
  const experience = isNonEmptyString(data.experience) ? (data.experience as string).trim() : '';
  const timestamp = new Date().toISOString();
  const orderRef = generateOrderRef();

  // Check env vars
  if (!process.env.YOCO_CO_SECRET_KEY || !process.env.NEXT_PUBLIC_BASE_URL) {
    console.error('Missing YOCO_CO_SECRET_KEY or NEXT_PUBLIC_BASE_URL');
    return NextResponse.json({ error: 'Payment system not configured' }, { status: 500 });
  }

  // Log registration intent
  logInfo('swingstrong_register', 'Registration started', { orderRef, email }).catch(console.error);

  // Write initial row to Google Sheet
  // Columns: A=Timestamp B=Email C=First Name D=Surname E=Role F=Level G=OrderRef H=Paid I=PaymentId
  const sheetId = process.env.SHEET_ID_SWINGSTRONG;
  const tab = process.env.SWINGSTRONG_SHEET_TAB;
  if (!sheetId || !tab) {
    // Without the sheet the payment webhook can't record the booking, so don't take payment.
    console.error('SHEET_ID_SWINGSTRONG or SWINGSTRONG_SHEET_TAB not set');
    return NextResponse.json({ error: 'Registration system not configured.' }, { status: 500 });
  }
  try {
    await appendToSheet(sheetId, `'${tab}'!A:I`, [
      [timestamp, email, name, surname, role, experience, orderRef, 'pending', ''],
    ]);
  } catch (err) {
    // Best-effort — don't block payment if sheet write fails
    logError('swingstrong_register', 'Sheet append failed', { orderRef }, err instanceof Error ? err : new Error(String(err))).catch(console.error);
  }

  // Create Yoco checkout
  // Note: checkout.id is the CHECKOUT ID (not a payment ID — paymentId is null until payment completes).
  // The checkout ID is stored in yoco_api_results.response_id so the webhook can correlate it
  // with the payment ID received in event.payload.id.
  const amountCents = 35000; // R350

  const yocoBody = {
    amount: amountCents,
    currency: 'ZAR',
    successUrl: `${process.env.NEXT_PUBLIC_BASE_URL}/swingstrong/success?ref=${orderRef}`,
    cancelUrl: `${process.env.NEXT_PUBLIC_BASE_URL}/swingstrong/cancelled?ref=${orderRef}`,
    failureUrl: `${process.env.NEXT_PUBLIC_BASE_URL}/swingstrong/cancelled?ref=${orderRef}`,
    clientReferenceId: orderRef,
    metadata: {
      orderId: orderRef,
      customerEmail: email,
      source: 'swingstrong_workshop',
    },
    lineItems: [
      {
        displayName: 'Swing Strong Workshop',
        quantity: 1,
        pricingDetails: { price: amountCents },
        description: 'Swing Strong: Mobility & Movement for WCS — 6 September 2026',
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

    // Log Yoco API response to blob
    logApiResponse(
      'yoco',
      'https://payments.yoco.com/api/checkouts',
      { ...yocoBody, metadata: { ...yocoBody.metadata } },
      yocoResponse.status,
      yocoData
    ).catch(console.error);

    if (!yocoResponse.ok) {
      logError('swingstrong_register', 'Yoco checkout failed', { orderRef, status: yocoResponse.status }).catch(console.error);
      return NextResponse.json({ error: 'Failed to create payment. Please try again.' }, { status: 500 });
    }

    // checkoutId is the Yoco-generated ID for this checkout session.
    // paymentId from the checkout response is null — it gets populated via webhook once payment completes.
    const checkoutId: string = yocoData.id;

    // Persist to yoco_api_results (requires registration_id to be nullable — see SQL script)
    saveSwingStrongYocoResult({
      requestTimestamp,
      requestAmount: amountCents,
      responseStatus: yocoResponse.status,
      responseId: checkoutId,
      processingMode: yocoData.processingMode || null,
    }).catch(err => logError('swingstrong_register', 'DB yoco_api_results write failed', { orderRef }, err instanceof Error ? err : new Error(String(err))).catch(console.error));

    logInfo('swingstrong_register', 'Checkout created', { orderRef, checkoutId }).catch(console.error);

    return NextResponse.json({
      success: true,
      checkoutUrl: yocoData.redirectUrl,
      reference: orderRef,
    });
  } catch (err) {
    logError('swingstrong_register', 'Unexpected error', { orderRef }, err instanceof Error ? err : new Error(String(err))).catch(console.error);
    return NextResponse.json({ error: 'Failed to process registration. Please try again.' }, { status: 500 });
  }
}
