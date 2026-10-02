import { type NextRequest } from 'next/server';
import {
  GUEST_SESSION_COOKIE,
  HttpBoundaryError,
  parseExactJsonObject,
  requestRateSubject,
  requireSameOriginJsonMutation,
} from '../../_server/http';
import {
  clearGuestCookie,
  jsonNoStore,
  resolveBrowserPrincipal,
  routeErrorResponse,
} from '../../_server/route-support';
import { getServerRuntime } from '../../_server/runtime';
import { requestCorrelationId, safeErrorCategory } from '../../_server/production-logging';

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  const correlationId = requestCorrelationId(request);
  try {
    requireSameOriginJsonMutation(request, runtime.config);
    const body = await parseExactJsonObject(request, ['idempotencyKey']);
    if (typeof body.idempotencyKey !== 'string') {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    const principal = await resolveBrowserPrincipal(request, runtime);
    await runtime.rateLimiter.consume(
      'claim_attempt',
      principal?.userId ?? requestRateSubject(request, runtime.config),
    );
    const claim = await runtime.claims.claimGuestHistory({
      principal,
      rawGuestToken: request.cookies.get(GUEST_SESSION_COOKIE)?.value,
      idempotencyKey: body.idempotencyKey,
    });
    // Core claim is already durable. If projection fails, retain the cookie and return an error;
    // retrying the same canonical claim safely reconciles analytics/referral/ledger effects.
    if (principal)
      await runtime.growth?.lifecycle.reconcileUser(principal.userId, 'CLAIM_RECONCILIATION');
    const response = jsonNoStore({
      saved: true,
      outcome: claim.outcome,
      claimedAttemptCount: claim.claimedAttemptCount,
    });
    clearGuestCookie(response, request, runtime);
    runtime.logger.record('info', 'guest_claim_succeeded', {
      correlationId,
      channel: 'web',
      outcome: claim.outcome,
      claimedAttemptCount: claim.claimedAttemptCount,
    });
    return response;
  } catch (error) {
    runtime.logger.record('warn', 'guest_claim_failed', {
      correlationId,
      channel: 'web',
      failureClass: safeErrorCategory(error),
    });
    return routeErrorResponse(error);
  }
}
