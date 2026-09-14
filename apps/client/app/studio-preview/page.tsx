import { notFound } from 'next/navigation';
import { isReviewSurfaceEnabled } from '../_server/config';
import { StudioPreviewFrame } from './preview-frame';

export default function StudioPreviewPage() {
  if (!isReviewSurfaceEnabled()) notFound();
  const studioOrigin = process.env.ANSWER_MYSTERY_STUDIO_ORIGIN ?? 'http://localhost:3001';
  const url = new URL(studioOrigin);
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.origin !== studioOrigin ||
    url.username ||
    url.password
  )
    throw new Error('Invalid Studio preview origin');
  return <StudioPreviewFrame studioOrigin={studioOrigin} />;
}
