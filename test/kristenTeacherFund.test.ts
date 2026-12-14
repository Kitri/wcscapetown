/** @jest-environment node */
const TEACHERS = [
  ['List of teachers as of December 2026'],
  ['Teacher', '', 'Main Role', 'Email'],
  ['Tim', 'Crombie', 'Lead', 'Tim@Example.com '],
  ['Archive'],
  ['Old', 'Teacher', 'Lead', 'old@example.com'],
];
let intensiveRows: string[][] = [];

jest.mock('@/lib/googleSheets', () => ({
  appendToSheet: jest.fn(async (_id: string, _range: string, rows: string[][]) => { intensiveRows.push(...rows); }),
  getSheetValues: jest.fn(async (_id: string, range: string) => (range.startsWith('Teachers') ? TEACHERS : intensiveRows)),
}));
jest.mock('@/lib/blobLogger', () => ({ logInfo: jest.fn().mockResolvedValue(undefined), logError: jest.fn().mockResolvedValue(undefined), logApiResponse: jest.fn().mockResolvedValue(undefined) }));
jest.mock('@/lib/db', () => ({ saveSwingStrongYocoResult: jest.fn() }));
jest.mock('@/lib/server/kristenIntensiveEmail', () => ({ sendIntensiveConfirmation: jest.fn().mockResolvedValue({ ok: true }) }));

import { POST as register } from '@/app/api/kristen-intensive/register/route';
import { POST as teacherCheck } from '@/app/api/kristen-intensive/teacher-check/route';
import { sendIntensiveConfirmation } from '@/lib/server/kristenIntensiveEmail';

const req = (body: object) => new Request('http://x/api', { method: 'POST', body: JSON.stringify(body) });
const booking = (email: string) => req({ name: 'Jo', surname: 'Bo', email, teacherFund: true });

describe('kristen intensive teacher fund', () => {
  beforeEach(() => { intensiveRows = []; });

  it('only recognises teachers above the Archive row', async () => {
    expect(await (await teacherCheck(req({ email: 'tim@example.com' }))).json()).toEqual({ teacher: true });
    expect(await (await teacherCheck(req({ email: 'old@example.com' }))).json()).toEqual({ teacher: false });
    expect(await (await teacherCheck(req({ email: 'someone@example.com' }))).json()).toEqual({ teacher: false });
  });

  it('refuses the fund for a non-teacher email', async () => {
    const res = await register(booking('old@example.com'));
    expect(res.status).toBe(403);
    expect(intensiveRows).toHaveLength(0);
  });

  it('books a teacher without Yoco, then refuses a second fund booking', async () => {
    const fetchSpy = jest.spyOn(global, 'fetch');
    const res = await register(booking('TIM@example.com'));
    const json = await res.json();
    expect(res.status).toBe(200);
    expect(json.checkoutUrl).toMatch(/^\/kristen-intensive\/success\?ref=KW-.*&fund=teacher$/);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(intensiveRows[0][7]).toBe('teacher_fund');
    expect(sendIntensiveConfirmation).toHaveBeenCalledWith(expect.objectContaining({ teacherFund: true }));

    const again = await register(booking('tim@example.com'));
    expect(again.status).toBe(409);
    expect(intensiveRows).toHaveLength(1);
  });
});
