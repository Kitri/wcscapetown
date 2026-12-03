import type { Metadata } from 'next';
import ScheduleClient from './ScheduleClient';
import { getScheduleRole } from '@/lib/server/kristenPrivates';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: "Kristen's schedule | WCS Cape Town",
  robots: { index: false, follow: false },
};

export default async function KristenSchedulePage() {
  return <ScheduleClient initialRole={await getScheduleRole()} />;
}
