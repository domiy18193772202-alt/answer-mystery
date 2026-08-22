import Prototype from '../prototype';

export default async function ClientPrototypeRoutePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string[] }>;
  searchParams: Promise<{ motion?: string }>;
}) {
  const { slug } = await params;
  const { motion } = await searchParams;
  const initialMotion = motion === 'full' || motion === 'reduced' ? motion : 'system';
  return <Prototype initialMotion={initialMotion} initialPath={`/${slug.join('/')}`} />;
}
