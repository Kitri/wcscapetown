import type { Metadata } from 'next';
import VoteClient from './VoteClient';

export const metadata: Metadata = {
  title: 'Routine vote | WCS Cape Town',
  description: 'Help us pick the 3 couples for the salsa festival routine.',
  robots: { index: false, follow: false },
  openGraph: {
    title: 'Help us pick our 3 salsa festival couples 💃🕺',
    description: 'Watch the 4 audition videos and pick the couples who would light up the stage.',
  },
};

export default function RoutineVotePage() {
  return <VoteClient />;
}
