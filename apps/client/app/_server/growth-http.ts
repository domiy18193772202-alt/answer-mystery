import { GrowthApplicationError } from '@answer-mystery/domain/growth';
import type { NextRequest } from 'next/server';
import { HttpBoundaryError, parseExactJsonObject, requireSameOriginJsonMutation } from './http';
import { jsonNoStore, resolveAttemptAuthority } from './route-support';
import { getServerRuntime } from './runtime';

export function growthJson(body: unknown, status = 200) {
  const response = jsonNoStore(body, { status });
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  response.headers.set('Vary', 'Cookie');
  return response;
}
export function requireGrowthRuntime() {
  const runtime = getServerRuntime();
  if (!runtime.growth) throw new GrowthApplicationError('PROVIDER_UNAVAILABLE');
  return { runtime, growth: runtime.growth };
}
export const isGrowthJsonContentType = (value: string | null) =>
  /^application\/json(?:\s*;\s*charset\s*=\s*(?:utf-8|"utf-8"))?$/i.test(value ?? '');
export async function growthAuthority(request: NextRequest, mutation = false) {
  const { runtime, growth } = requireGrowthRuntime();
  if (mutation) {
    requireSameOriginJsonMutation(request, runtime.config);
    if (request.headers.get('origin') !== runtime.config.applicationOrigin)
      throw new HttpBoundaryError(403, 'origin_rejected');
    if (!isGrowthJsonContentType(request.headers.get('content-type')))
      throw new HttpBoundaryError(415, 'json_required');
  }
  const authority = await resolveAttemptAuthority(request, runtime);
  const owner = {
    kind: authority.owner.kind === 'guest' ? ('anonymous' as const) : ('user' as const),
    id: authority.owner.id,
  };
  await runtime.rateLimiter.consume(
    'answer_mutation',
    `gate6:${request.nextUrl.pathname}:${authority.rateSubject}`,
  );
  return { runtime, growth, owner };
}
export async function emptyGrowthMutation(request: NextRequest) {
  const context = await growthAuthority(request, true);
  await parseExactJsonObject(request, []);
  return context;
}
