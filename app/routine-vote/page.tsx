import type { Metadata } from 'next';
import VoteClient from './VoteClient';

export const metadata: Metadata = {
  title: 'WCS routine performance vote | WCS Cape Town',
  description: 'West Coast Swing Cape Town is performing at the salsa festival on Sat 19 Dec. Help pick our performing couples.',
  robots: { index: false, follow: false },
  openGraph: {
    title: 'Help pick our WCS performing couples 💃🕺',
    description: 'WCS Cape Town is performing at the salsa festival on Sat 19 Dec! Watch the audition videos and vote. It takes 5 minutes; voting closes 2pm Sat 12 Dec.',
    images: [
      {
        url: 'https://www.wcscapetown.co.za/images/routine/routine-vote-og.jpg',
        width: 1200,
        height: 630,
        alt: 'WCS Cape Town dancers: help pick our performing couples for the salsa festival',
      },
    ],
  },
  twitter: { card: 'summary_large_image' },
};

export default function RoutineVotePage() {
  return <VoteClient />;
}
