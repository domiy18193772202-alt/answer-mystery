import Prototype from './prototype';
import { headers } from 'next/headers';
import ClosedLaunch from './closed-launch';
import { readPublicEntryState } from './_server/public-entry';

export const dynamic = 'force-dynamic';

export default async function ClientPrototypePage({
  searchParams,
}: {
  searchParams: Promise<{ motion?: string }>;
}) {
  const state = await readPublicEntryState(await headers());
  if (state !== 'OPEN') return <ClosedLaunch state={state} />;
  const { motion } = await searchParams;
  const initialMotion = motion === 'full' || motion === 'reduced' ? motion : 'system';
  return <Prototype initialMotion={initialMotion} />;
}
