import { type NextRequest } from 'next/server';
import { HttpBoundaryError } from '../../../_server/http';
import {
  jsonNoStore,
  resolveBrowserPrincipal,
  routeErrorResponse,
} from '../../../_server/route-support';
import { getServerRuntime } from '../../../_server/runtime';

export const dynamic = 'force-dynamic';

export async function GET(request: NextRequest) {
  const runtime = getServerRuntime();
  try {
    if ([...request.nextUrl.searchParams].length > 0) {
      throw new HttpBoundaryError(400, 'unexpected_query_parameter');
    }
    const principal = await resolveBrowserPrincipal(request, runtime);
    return jsonNoStore(await runtime.archive.getCollection(principal));
  } catch (error) {
    return routeErrorResponse(error);
  }
}
