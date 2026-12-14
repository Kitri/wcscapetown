import type { Metadata } from 'next';
import VoteClient from './VoteClient';

export const metadata: Metadata = {
  title: 'WCS routine performance | WCS Cape Town',
  description: 'West Coast Swing Cape Town is performing at the salsa festival on Sat 19 Dec. Meet our performing couples.',
  robots: { index: false, follow: false },
  openGraph: {
    title: 'Our WCS performing couples 🎉',
    description: 'WCS Cape Town is performing at the salsa festival on Sat 19 Dec. Meet our performing couples!',
  },
};

export default function RoutineVotePage() {
  return <VoteClient />;
}
