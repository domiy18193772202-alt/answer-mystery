import 'server-only';
import type { ServerRuntimeConfig } from './config';
import { HttpBoundaryError } from './http';
import { getServerRuntime } from './runtime';

export type PublicEntryState = 'OPEN' | 'CLOSED' | 'UNAVAILABLE';

export function assertPublicEntryRequest(
  headers: Pick<Headers, 'get'>,
  config: Pick<ServerRuntimeConfig, 'environment' | 'applicationOrigin' | 'trustedProxy'>,
): void {
  if (config.environment !== 'production') return;
  const expected = new URL(config.applicationOrigin);
  if (
    expected.protocol !== 'https:' ||
    !config.trustedProxy ||
    headers.get('host')?.toLowerCase() !== expected.host.toLowerCase() ||
    headers.get('x-forwarded-host')?.toLowerCase() !== expected.host.toLowerCase() ||
    headers.get('x-forwarded-proto') !== 'https' ||
    (headers.get('origin') !== null && headers.get('origin') !== config.applicationOrigin)
  )
    throw new HttpBoundaryError(400, 'host_rejected');
}

export async function readPublicEntryState(
  headers: Pick<Headers, 'get'>,
): Promise<PublicEntryState> {
  if (process.env.NODE_ENV !== 'production') return 'OPEN';
  const runtime = getServerRuntime();
  assertPublicEntryRequest(headers, runtime.config);
  try {
    if (!runtime.published) return 'UNAVAILABLE';
    return (await runtime.published.catalog()).length > 0 ? 'OPEN' : 'CLOSED';
  } catch {
    return 'UNAVAILABLE';
  }
}
