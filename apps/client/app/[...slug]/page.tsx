import { notFound } from 'next/navigation';
import Prototype from '../prototype';

export default async function ClientPrototypeRoutePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<{ motion?: string }>;
}) {
  const { slug } = await params;
  if (slug[0] === 'assets') notFound();
  const { motion } = await searchParams;
  const initialMotion = motion === 'full' || motion === 'reduced' ? motion : 'system';
  return <Prototype initialMotion={initialMotion} initialPath={`/${slug.join('/')}`} />;
}
