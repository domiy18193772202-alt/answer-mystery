import { studioV2CommandSchema } from '@answer-mystery/schemas';
import { z } from 'zod';
import {
  assertExactOrigin,
  assertStudioRequest,
  parseStrictJson,
  privateJson,
  safeRouteError,
} from '../../../_server/http';
import { studioToken } from '../../../_server/operations-v2';
import { getStudioRuntime } from '../../../_server/runtime';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const focusSchema = z
  .object({
    userId: z.string().min(1).max(200).optional(),
    orderId: z.string().min(1).max(200).optional(),
    conversationId: z.string().min(1).max(200).optional(),
  })
  .strict();
export async function GET(request: Request) {
  try {
    assertStudioRequest(request);
    const backend = getStudioRuntime();
    const actor = await backend.auth.authenticate(studioToken(request));
    const focus = focusSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    return privateJson({ ok: true, operations: await backend.operationsV2.snapshot(actor, focus) });
  } catch (error) {
    return safeRouteError(error);
  }
}
export async function POST(request: Request) {
  try {
    assertExactOrigin(request);
    const backend = getStudioRuntime();
    const actor = await backend.auth.authenticate(studioToken(request));
    return privateJson({
      ok: true,
      operations: await backend.operationsV2.execute(
        actor,
        await parseStrictJson(request, studioV2CommandSchema),
      ),
    });
  } catch (error) {
    return safeRouteError(error);
  }
}
