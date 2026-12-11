import type { Metadata } from 'next';
import VoteClient from './VoteClient';

export const metadata: Metadata = {
  title: 'Routine vote | WCS Cape Town',
  description: 'Help us pick the 3 couples for the salsa festival routine.',
  robots: { index: false, follow: false },
  openGraph: {
    title: 'Help us pick our 3 salsa festival couples 💃🕺',
    description: 'Watch the 4 audition videos and pick the couples who would light up the stage.',
    images: [
      {
        url: 'https://www.wcscapetown.co.za/images/routine/routine-vote-og.jpg',
        width: 1200,
        height: 630,
        alt: 'WCS Cape Town dancers: help pick our 3 couples for the salsa festival',
      },
    ],
  },
  twitter: { card: 'summary_large_image' },
};

export default function RoutineVotePage() {
  return <VoteClient />;
}
