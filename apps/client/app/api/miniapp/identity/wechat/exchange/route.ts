import type { NextRequest } from 'next/server';
import { HttpBoundaryError, parseExactJsonObject } from '../../../../../_server/http';
import { requestCorrelationId, safeErrorCategory } from '../../../../../_server/production-logging';
import { routeErrorResponse } from '../../../../../_server/route-support';
import { getServerRuntime } from '../../../../../_server/runtime';
import { miniappGuestToken, miniappJson, requireMiniappClient } from '../../../_server';

export async function POST(request: NextRequest) {
  const correlationId = requestCorrelationId(request);
  const runtime = getServerRuntime();
  try {
    requireMiniappClient(request);
    const body = await parseExactJsonObject(request, ['code', 'idempotencyKey'], 1024);
    if (typeof body.code !== 'string' || !/^[A-Za-z0-9_-]{8,256}$/.test(body.code)) {
      throw new HttpBoundaryError(400, 'invalid_body');
    }
    const guest = await runtime.guestSessions.resolveForClaim(miniappGuestToken(request));
    await runtime.rateLimiter.consume('wechat_exchange', `guest:${guest.credential.id}`);
    if (runtime.wechatIdentity.providerKind === 'disabled') {
      return miniappJson({ state: 'NOT_CONFIGURED', claimedAttemptCount: 0 });
    }
    if (
      typeof body.idempotencyKey !== 'string' ||
      !/^[A-Za-z0-9._:-]{16,128}$/.test(body.idempotencyKey)
    ) {
      throw new HttpBoundaryError(400, 'invalid_body');
    }

    const authentication = await runtime.wechatIdentity.authenticate(body.code);
    try {
      const claim = await runtime.claims.claimGuestHistory({
        principal: authentication.principal,
        rawGuestToken: miniappGuestToken(request),
        idempotencyKey: body.idempotencyKey,
      });
      await runtime.growth?.lifecycle.reconcileUser(
        authentication.principal.userId,
        'CLAIM_RECONCILIATION',
      );
      runtime.logger.record('info', 'wechat_identity_exchange_succeeded', {
        correlationId,
        claimOutcome: claim.outcome,
        claimedAttemptCount: claim.claimedAttemptCount,
        providerKind: runtime.wechatIdentity.providerKind,
      });
      const response = miniappJson({
        state: 'AUTHENTICATED',
        sessionToken: authentication.rawSessionToken,
        claimOutcome: claim.outcome,
        claimedAttemptCount: claim.claimedAttemptCount,
      });
      response.headers.set('X-Request-Id', correlationId);
      return response;
    } catch (error) {
      await runtime.wechatIdentity.revokeSession(authentication.rawSessionToken).catch(() => {});
      throw error;
    }
  } catch (error) {
    runtime.logger.record('warn', 'wechat_identity_exchange_failed', {
      correlationId,
      category: safeErrorCategory(error),
      providerKind: runtime.wechatIdentity.providerKind,
    });
    const response = routeErrorResponse(error);
    response.headers.set('X-Request-Id', correlationId);
    return response;
  }
}
