import { notFound } from 'next/navigation';
import Prototype from '../prototype';
import { headers } from 'next/headers';
import ClosedLaunch from '../closed-launch';
import { readPublicEntryState } from '../_server/public-entry';

export const dynamic = 'force-dynamic';

export default async function ClientPrototypeRoutePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<{ motion?: string }>;
}) {
  const { slug } = await params;
  if (slug[0] === 'assets') notFound();
  if (['studio', 'admin', 'studio-preview'].includes(slug[0])) notFound();
  const state = await readPublicEntryState(await headers());
  if (state !== 'OPEN') return <ClosedLaunch state={state} />;
  const { motion } = await searchParams;
  const initialMotion = motion === 'full' || motion === 'reduced' ? motion : 'system';
  return <Prototype initialMotion={initialMotion} initialPath={`/${slug.join('/')}`} />;
}
