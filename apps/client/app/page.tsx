import Prototype from './prototype';

export default async function ClientPrototypePage({
  searchParams,
}: {
  searchParams: Promise<{ motion?: string }>;
}) {
  const { motion } = await searchParams;
  const initialMotion = motion === 'full' || motion === 'reduced' ? motion : 'system';
  return <Prototype initialMotion={initialMotion} />;
}
