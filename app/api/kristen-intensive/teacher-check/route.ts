import { NextResponse } from 'next/server';
import { isCurrentTeacherEmail } from '@/lib/server/teacherEmails';

// Tells the booking form whether to show the "Pay using teacher fund" box.
// The register route checks the email again, so this is only for display.
export async function POST(request: Request) {
  let email = '';
  try {
    const body = (await request.json()) as { email?: unknown };
    email = typeof body.email === 'string' ? body.email : '';
  } catch {
    return NextResponse.json({ teacher: false }, { status: 400 });
  }
  try {
    return NextResponse.json({ teacher: await isCurrentTeacherEmail(email) });
  } catch (err) {
    console.error('Teacher email check failed:', err);
    return NextResponse.json({ teacher: false });
  }
}
