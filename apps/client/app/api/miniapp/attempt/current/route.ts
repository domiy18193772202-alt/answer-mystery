import type { NextRequest } from 'next/server';
import { attemptRecordDto, readCurrentAttempt } from '../../../../_server/attempt-record';
import { routeErrorResponse } from '../../../../_server/route-support';
import { miniappAttemptOwner, miniappJson, resolveMiniappAuthority } from '../../_server';

export async function GET(request: NextRequest) {
  try {
    const unexpected = [...request.nextUrl.searchParams.keys()].filter((key) => key !== 'testSlug');
    const testSlug = request.nextUrl.searchParams.get('testSlug') ?? '';
    if (
      unexpected.length ||
      !/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(testSlug) ||
      testSlug.length > 128
    ) {
      return miniappJson({ error: 'invalid_query' }, 400);
    }
    const authority = await resolveMiniappAuthority(request);
    const record = await readCurrentAttempt(
      authority.runtime,
      miniappAttemptOwner(authority),
      testSlug,
    );
    return miniappJson({ attempt: record ? attemptRecordDto(record) : null });
  } catch (error) {
    return routeErrorResponse(error);
  }
}
