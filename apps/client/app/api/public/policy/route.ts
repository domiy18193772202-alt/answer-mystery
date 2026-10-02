import type { NextRequest } from 'next/server';
import { requireCanonicalRequestHost } from '../../../_server/http';
import { jsonNoStore, routeErrorResponse } from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export async function GET(request: NextRequest) {
  try {
    const runtime = getServerRuntime();
    requireCanonicalRequestHost(request, runtime.config);
    return jsonNoStore(runtime.config.publicPolicy);
  } catch (error) {
    return routeErrorResponse(error);
  }
}
