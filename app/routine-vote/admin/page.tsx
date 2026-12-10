import type { Metadata } from 'next';
import { isAdmin } from '@/lib/server/routineVote';
import AdminClient from './AdminClient';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Routine vote admin | WCS Cape Town',
  robots: { index: false, follow: false },
};

export default async function RoutineVoteAdminPage() {
  return <AdminClient initialAuthed={await isAdmin()} />;
}
