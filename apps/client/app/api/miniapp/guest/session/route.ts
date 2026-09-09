import type { NextRequest } from 'next/server';
import { parseExactJsonObject, requestRateSubject } from '../../../../_server/http';
import { routeErrorResponse } from '../../../../_server/route-support';
import { getServerRuntime } from '../../../../_server/runtime';
import { miniappJson, requireMiniappClient } from '../../_server';

export async function POST(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    requireMiniappClient(request);
    await parseExactJsonObject(request, []);
    await runtime.rateLimiter.consume(
      'guest_session_issuance',
      requestRateSubject(request, runtime.config),
    );
    const issued = await runtime.guestSessions.issue();
    return miniappJson({ session: 'created', sessionToken: issued.rawToken }, 201);
  } catch (error) {
    return routeErrorResponse(error);
  }
}
