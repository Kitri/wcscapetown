/** @jest-environment node */
import crypto from 'crypto';

// ── Fake spreadsheets ────────────────────────────────────────────────────────
const TEACHERS = [
  ['List of teachers as of December 2026'],
  ['Teacher', '', 'Main Role', 'Email', 'Alias', 'Note'],
  ['Tim', 'Crombie', 'Lead', 'Tim@Example.com ', 'Tim'],
  ['Michael', 'Rapson', 'Lead', 'mr@example.com', 'Michael R'],
  ['Monique', 'Botha', 'Follow', 'mo@example.com', 'Monique'],
  ['Nofund', 'Person', 'Lead', 'nofund@example.com', 'Nofund'],
  ['Almost', 'There', 'Lead', 'almost@example.com', 'Almost'],
  [''],
  ['Archive'],
  ['Old', 'Teacher', 'Lead', 'old@example.com', 'Old'],
];
const TEACHER_FUND = [
  ['Teacher balances', '', '', '', '', '', '', '', '', '', '', 'Expense and refund requests'],
  ['Teacher', '', 'Balances after SafariSwing', 'Sep', 'Oct', 'Nov', 'Dec', 'New balance', 'Requests to date', 'Current balance', '', 'Date', 'Teacher', 'Type', 'Description', 'Amount'],
  ['TIM', '', '', '', '', '', '', '', '', 'R1,094.00', '', '14 Dec 2026', 'Tim', 'Refund', 'Video review', 'R2,200.00'],
  ['Michael  R', '', '', '', '', '', '', '', '', 'R148.00'],
  ['Monique', '', '', '', '', '', '', '', '', 'R0.00'],
  ['Almost', '', '', '', '', '', '', '', '', 'R249.00'],
  [''],
  ['Total', '', '', '', '', '', '', '', '', 'R17,023.00'],
  ['Nofund', '', '', '', '', '', '', '', '', 'R999.00'], // below the first blank row: not a balance
];
let bookings: (string | number)[][] = [];
const HEADER = ['Timestamp', 'Email', 'First Name', 'Surname', 'Role', 'Level', 'OrderID', 'Status', 'payment_id', 'Teacher fund', 'Yoco'];

jest.mock('@/lib/googleSheets', () => ({
  appendToSheet: jest.fn(async (_id: string, _range: string, rows: (string | number)[][]) => { bookings.push(...rows); }),
  getSheetValues: jest.fn(async (id: string, range: string) => {
    if (range === "'Teachers'!A:E") return TEACHERS;
    if (range === "'Teacher Fund'") return TEACHER_FUND;
    if (range.startsWith("'Kristen Workshop'") && id === 'kw-sheet') return bookings.map((r) => r.map(String));
    throw new Error(`Unexpected read ${id} ${range}`);
  }),
  updateSheetValues: jest.fn(async (_id: string, range: string, values: string[][]) => {
    const m = /H(\d+):I\d+/.exec(range);
    if (m) {
      const row = bookings[Number(m[1]) - 1];
      row[7] = values[0][0];
      row[8] = values[0][1];
    }
  }),
}));
jest.mock('@/lib/blobLogger', () => ({
  logInfo: jest.fn().mockResolvedValue(undefined),
  logError: jest.fn().mockResolvedValue(undefined),
  logApiResponse: jest.fn().mockResolvedValue(undefined),
}));
jest.mock('@/lib/db', () => ({ saveSwingStrongYocoResult: jest.fn().mockResolvedValue(undefined), updateYocoPaymentId: jest.fn() }));
jest.mock('@/lib/server/kristenIntensiveEmail', () => ({ sendIntensiveConfirmation: jest.fn().mockResolvedValue({ ok: true }) }));

process.env.SHEET_ID_KRISTEN_INTENSIVE = 'kw-sheet';
process.env.KRISTEN_WORKSHOP_TAB = 'Kristen Workshop';
process.env.TEACHERS_TAB = 'Teachers';
process.env.TEACHER_FUND_TAB = 'Teacher Fund';
process.env.SHEET_ID_TEACHING_ROSTER = 'roster-sheet';
process.env.YOCO_CO_SECRET_KEY = 'sk_test';
process.env.NEXT_PUBLIC_BASE_URL = 'https://site.test';
process.env.YOCO_WEBHOOK_SECRET = 'whsec_' + Buffer.from('secret').toString('base64');

import { POST as register } from '@/app/api/kristen-intensive/register/route';
import { POST as lookup } from '@/app/api/kristen-intensive/lookup/route';
import { POST as webhook } from '@/app/api/webhooks/yoco/route';
import { sendIntensiveConfirmation } from '@/lib/server/kristenIntensiveEmail';
import { parseRandsToCents, clearTeacherFundCache } from '@/lib/server/teacherFund';

const req = (body: object) => new Request('http://x/api', { method: 'POST', body: JSON.stringify(body) });
const person = (email: string, name: string, surname: string, extra: object = {}) => req({ email, name, surname, ...extra });
const look = async (email: string, firstName: string, surname: string) => (await lookup(req({ email, firstName, surname }))).json();

let fetchMock: jest.Mock;
beforeEach(() => {
  bookings = [HEADER];
  clearTeacherFundCache();
  (sendIntensiveConfirmation as jest.Mock).mockClear();
  fetchMock = jest.fn(async () => ({ ok: true, status: 200, json: async () => ({ id: 'ch_1', redirectUrl: 'https://pay.yoco/ch_1' }) }));
  global.fetch = fetchMock as unknown as typeof fetch;
});

describe('money parsing', () => {
  it('parses sheet currency cells', () => {
    expect(parseRandsToCents('R1,521.00')).toBe(152100);
    expect(parseRandsToCents('R0.00')).toBe(0);
    expect(parseRandsToCents('-R50.00')).toBe(-5000);
    expect(parseRandsToCents('')).toBeNull();
  });
});

describe('lookup', () => {
  it('matches a current teacher on email + first name + surname, case-insensitive, and returns the fund balance via the alias', async () => {
    expect(await look('TIM@example.com', 'tim', 'CROMBIE')).toEqual({ alreadyBooked: false, teacher: { balanceCents: 109400, priceCents: 25000 } });
    expect(await look('mr@example.com', 'Michael', 'Rapson')).toEqual({ alreadyBooked: false, teacher: { balanceCents: 14800, priceCents: 25000 } });
  });
  it('gives no teacher option to a partner booked with the teacher email, archived teachers, or strangers', async () => {
    expect((await look('tim@example.com', 'Sam', 'Crombie')).teacher).toBeNull();
    expect((await look('old@example.com', 'Old', 'Teacher')).teacher).toBeNull();
    expect((await look('x@example.com', 'X', 'Y')).teacher).toBeNull();
  });
  it('returns a null balance when the alias is not on the Teacher Fund tab', async () => {
    expect((await look('nofund@example.com', 'Nofund', 'Person')).teacher).toEqual({ balanceCents: null, priceCents: 25000 });
  });
  it('flags someone already booked, but not an abandoned pending row', async () => {
    bookings.push(['t', 'a@example.com', 'Ann', 'Lee', '', '', 'KW-1', 'pending', '', 0, 250]);
    expect((await look('a@example.com', 'Ann', 'Lee')).alreadyBooked).toBe(false);
    bookings.push(['t', 'a@example.com', 'Ann', 'Lee', '', '', 'KW-2', 'paid', 'p_1', 0, 250]);
    expect((await look('A@example.com', 'ann', 'lee')).alreadyBooked).toBe(true);
    // Same email, different person (partner) is not booked
    expect((await look('a@example.com', 'Bob', 'Lee')).alreadyBooked).toBe(false);
  });
});

describe('register', () => {
  it('refuses a second booking for the same person (any payment method)', async () => {
    bookings.push(['t', 'a@example.com', 'Ann', 'Lee', '', '', 'KW-2', 'teacher_fund', '', 250, 0]);
    const res = await register(person('a@example.com', 'Ann', 'Lee'));
    expect(res.status).toBe(409);
    expect((await res.json()).alreadyBooked).toBe(true);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('normal booking: pending row with Yoco R250, checkout for R250', async () => {
    const res = await register(person('x@example.com', 'X', 'Y'));
    expect(res.status).toBe(200);
    expect(bookings[1][7]).toBe('pending');
    expect(bookings[1].slice(9)).toEqual([0, 250]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).amount).toBe(25000);
  });

  it('teacher with enough balance: teacher_fund row, no Yoco, email with fund amount', async () => {
    const res = await register(person('tim@example.com', 'Tim', 'Crombie', { teacherFund: true, expectedFundCents: 25000 }));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.checkoutUrl).toMatch(/^\/kristen-intensive\/success\?ref=KW-.*&fund=25000$/);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(bookings[1][7]).toBe('teacher_fund');
    expect(bookings[1].slice(9)).toEqual([250, 0]);
    expect(sendIntensiveConfirmation).toHaveBeenCalledWith(expect.objectContaining({ fundCents: 25000, yocoCents: 0 }));
  });

  it('teacher with less than R250: fund covers the balance, Yoco charges the rest', async () => {
    const res = await register(person('mr@example.com', 'Michael', 'Rapson', { teacherFund: true, expectedFundCents: 14800 }));
    expect(res.status).toBe(200);
    expect(bookings[1][7]).toBe('teacher_fund_and_yoco_pending');
    expect(bookings[1].slice(9)).toEqual([148, 102]);
    const yoco = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(yoco.amount).toBe(10200);
    expect(yoco.successUrl).toMatch(/&fund=14800$/);
    expect(sendIntensiveConfirmation).not.toHaveBeenCalled(); // sent once Yoco confirms
  });

  it('keeps the Yoco part at least R2 when the balance is just under R250', async () => {
    const res = await register(person('almost@example.com', 'Almost', 'There', { teacherFund: true, expectedFundCents: 24800 }));
    expect(res.status).toBe(200);
    expect(bookings[1].slice(9)).toEqual([248, 2]);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body).amount).toBe(200);
  });

  it('refuses when the balance changed since the form showed it', async () => {
    const res = await register(person('mr@example.com', 'Michael', 'Rapson', { teacherFund: true, expectedFundCents: 25000 }));
    expect(res.status).toBe(409);
    expect((await res.json()).balanceChanged).toBe(true);
    expect(bookings).toHaveLength(1);
  });

  it('refuses the fund with a zero balance, a missing fund row, a partner, or a non-teacher', async () => {
    for (const p of [
      person('mo@example.com', 'Monique', 'Botha', { teacherFund: true }),
      person('nofund@example.com', 'Nofund', 'Person', { teacherFund: true }),
      person('tim@example.com', 'Sam', 'Crombie', { teacherFund: true }),
      person('old@example.com', 'Old', 'Teacher', { teacherFund: true }),
    ]) {
      expect((await register(p)).status).toBe(403);
    }
    expect(bookings).toHaveLength(1);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('fails clearly when the bookings tab name is not configured', async () => {
    delete process.env.KRISTEN_WORKSHOP_TAB;
    try {
      const res = await register(person('x@example.com', 'X', 'Y'));
      expect(res.status).toBe(500);
      expect(bookings).toHaveLength(1);
    } finally {
      process.env.KRISTEN_WORKSHOP_TAB = 'Kristen Workshop';
    }
  });

  it('fails clearly when the bookings sheet ID is not configured', async () => {
    delete process.env.SHEET_ID_KRISTEN_INTENSIVE;
    try {
      const res = await register(person('x@example.com', 'X', 'Y'));
      expect(res.status).toBe(500);
      expect(bookings).toHaveLength(1);
    } finally {
      process.env.SHEET_ID_KRISTEN_INTENSIVE = 'kw-sheet';
process.env.KRISTEN_WORKSHOP_TAB = 'Kristen Workshop';
process.env.TEACHERS_TAB = 'Teachers';
process.env.TEACHER_FUND_TAB = 'Teacher Fund';
    }
  });
});

describe('Yoco webhook', () => {
  const send = async (orderId: string, amount: number) => {
    const body = JSON.stringify({
      id: 'evt_1',
      type: 'payment.succeeded',
      payload: { id: 'p_1', amount, metadata: { orderId, source: 'kristen_intensive' } },
    });
    const id = 'msg_1';
    const ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto.createHmac('sha256', Buffer.from('secret')).update(`${id}.${ts}.${body}`).digest('base64');
    const { NextRequest } = await import('next/server');
    return webhook(new NextRequest('http://x/api/webhooks/yoco', {
      method: 'POST',
      body,
      headers: { 'webhook-id': id, 'webhook-timestamp': ts, 'webhook-signature': `v1,${sig}` },
    }));
  };

  it('marks a split booking teacher_fund_and_yoco_paid and emails both amounts, once', async () => {
    bookings.push(['t', 'mr@example.com', 'Michael', 'Rapson', '', '', 'KW-S', 'teacher_fund_and_yoco_pending', '', 148, 102]);
    expect((await send('KW-S', 10200)).status).toBe(200);
    expect(bookings[1][7]).toBe('teacher_fund_and_yoco_paid');
    expect(sendIntensiveConfirmation).toHaveBeenCalledWith(expect.objectContaining({ fundCents: 14800, yocoCents: 10200 }));
    await send('KW-S', 10200); // Yoco retry
    expect(sendIntensiveConfirmation).toHaveBeenCalledTimes(1);
  });

  it('leaves a teacher-fund-only booking alone if a Yoco payment arrives for it', async () => {
    bookings.push(['t', 'tim@example.com', 'Tim', 'Crombie', '', '', 'KW-F', 'teacher_fund', '', 250, 0]);
    expect((await send('KW-F', 25000)).status).toBe(200);
    expect(bookings[1][7]).toBe('teacher_fund');
    expect(sendIntensiveConfirmation).not.toHaveBeenCalled();
  });

  it('returns 500 so Yoco retries when the sheet cannot be updated', async () => {
    bookings.push(['t', 'x@example.com', 'X', 'Y', '', '', 'KW-E', 'pending', '', 0, 250]);
    const { updateSheetValues } = await import('@/lib/googleSheets');
    (updateSheetValues as jest.Mock).mockRejectedValueOnce(new Error('Sheets down'));
    expect((await send('KW-E', 25000)).status).toBe(500);
    expect(bookings[1][7]).toBe('pending');
    expect(sendIntensiveConfirmation).not.toHaveBeenCalled();
  });

  it('marks a normal booking paid', async () => {
    bookings.push(['t', 'x@example.com', 'X', 'Y', '', '', 'KW-N', 'pending', '', 0, 250]);
    await send('KW-N', 25000);
    expect(bookings[1][7]).toBe('paid');
    expect(sendIntensiveConfirmation).toHaveBeenCalledWith(expect.objectContaining({ fundCents: 0, yocoCents: 25000 }));
  });
});
