import { z } from 'zod';
import { StudioApplicationError } from '@answer-mystery/application';
import { REVIEW_ACCOUNTS } from '../../../review-accounts';
import { localReviewLoginEnabled } from '../../../_server/operations-v2';
import {
  assertExactOrigin,
  parseStrictJson,
  privateJson,
  safeRouteError,
  STUDIO_SESSION_COOKIE,
} from '../../../_server/http';
import { getStudioRuntime } from '../../../_server/runtime';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z
  .object({
    account: z.enum([
      'owner',
      'admin',
      'editor',
      'finance',
      'analyst',
      'support-lead',
      'support-a',
      'support-b',
    ]),
  })
  .strict();
export async function POST(request: Request) {
  try {
    assertExactOrigin(request);
    if (
      !localReviewLoginEnabled() ||
      request.headers.get('host') !== new URL(getStudioRuntime().config.appOrigin).host
    )
      throw new StudioApplicationError('PERMISSION_DENIED', '仅隔离本地评审环境可切换开发岗位。');
    const input = await parseStrictJson(request, schema);
    const session = await getStudioRuntime().auth.createDevelopmentSession(
      'studio-preview-' + input.account,
    );
    const response = privateJson({
      ok: true,
      home: REVIEW_ACCOUNTS.find((a) => a.key === input.account)!.home,
    });
    response.headers.set(
      'set-cookie',
      `${STUDIO_SESSION_COOKIE}=${session.token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=28800`,
    );
    return response;
  } catch (error) {
    return safeRouteError(error);
  }
}
