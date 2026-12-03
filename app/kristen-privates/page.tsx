import type { Metadata } from 'next';
import BookingClient from './BookingClient';

export const metadata: Metadata = {
  title: 'Private lessons with Kristen Wallace | WCS Cape Town',
  description: 'Book a 45-minute private West Coast Swing lesson with Kristen Wallace in Cape Town, 14–17 December 2026.',
};

export default function KristenPrivatesPage() {
  return <BookingClient />;
}
