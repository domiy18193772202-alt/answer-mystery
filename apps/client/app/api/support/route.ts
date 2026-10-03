import type { NextRequest } from 'next/server';
import { z } from 'zod';
import { HttpBoundaryError, parseExactJsonObject } from '../../_server/http';
import { growthAuthority } from '../../_server/growth-http';
import { jsonNoStore, routeErrorResponse } from '../../_server/route-support';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const schema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('create'),
      requestId: z.string().uuid(),
      subject: z.string().trim().min(2).max(120),
      text: z.string().trim().min(1).max(2000),
    })
    .strict(),
  z
    .object({
      action: z.literal('reply'),
      conversationId: z.string().min(1).max(200),
      requestId: z.string().uuid(),
      text: z.string().trim().min(1).max(2000),
      expectedRevision: z.number().int().min(1),
    })
    .strict(),
  z
    .object({
      action: z.literal('read'),
      conversationId: z.string().min(1).max(200),
      lastReadSequence: z.number().int().min(0),
    })
    .strict(),
]);
async function authority(request: NextRequest, mutation = false) {
  const context = await growthAuthority(request, mutation);
  if (context.owner.kind !== 'user') throw new HttpBoundaryError(401, 'authentication_required');
  if (!context.runtime.operationsV2)
    throw new HttpBoundaryError(503, 'operations_backend_unavailable');
  return { userId: context.owner.id, backend: context.runtime.operationsV2 };
}
function errorResponse(error: unknown) {
  if (error instanceof z.ZodError)
    return jsonNoStore({ error: 'invalid_support_payload' }, { status: 400 });
  if (error instanceof Error && error.name === 'StudioOperationsError') {
    const code = (error as Error & { code: string }).code;
    const status =
      code === 'PERMISSION_DENIED'
        ? 403
        : code === 'EDIT_CONFLICT' || code === 'IDEMPOTENCY_CONFLICT'
          ? 409
          : code === 'VALIDATION_FAILED'
            ? 422
            : 503;
    return jsonNoStore({ error: code }, { status });
  }
  return routeErrorResponse(error);
}
export async function GET(request: NextRequest) {
  try {
    const { userId, backend } = await authority(request);
    return jsonNoStore({ ok: true, ...(await backend.userInbox(userId)) });
  } catch (error) {
    return errorResponse(error);
  }
}
export async function POST(request: NextRequest) {
  try {
    const { userId, backend } = await authority(request, true);
    const input = schema.parse(
      await parseExactJsonObject(request, [
        'action',
        'conversationId',
        'requestId',
        'subject',
        'text',
        'expectedRevision',
        'lastReadSequence',
      ]),
    );
    if (input.action === 'create')
      return jsonNoStore({ ok: true, ...(await backend.userCreateConversation(userId, input)) });
    if (input.action === 'reply')
      return jsonNoStore({ ok: true, ...(await backend.userMessage(userId, input)) });
    await backend.userReceipt(userId, input.conversationId, input.lastReadSequence);
    return jsonNoStore({ ok: true });
  } catch (error) {
    return errorResponse(error);
  }
}
