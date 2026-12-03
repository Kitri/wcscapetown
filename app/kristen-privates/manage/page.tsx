import type { Metadata } from 'next';
import ManageClient from './ManageClient';

export const metadata: Metadata = {
  title: 'Your private lesson booking | WCS Cape Town',
  robots: { index: false, follow: false },
};

export default function ManageBookingPage() {
  return <ManageClient />;
}
