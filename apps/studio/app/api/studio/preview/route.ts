import { assertStudioRequest } from '../../../_server/http';
import { z } from 'zod';
import { buildStudioExperiencePreview, testGraphFromSnapshot } from '@answer-mystery/application';
import { genderPreferenceSchema } from '@answer-mystery/schemas';
import { STUDIO_SESSION_COOKIE, privateJson, safeRouteError } from '../../../_server/http';
import { getStudioRuntime } from '../../../_server/runtime';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const requestSchema = z
  .object({
    testId: z.string().min(1).max(160),
    characterId: z.string().min(1).max(160),
    preference: genderPreferenceSchema,
  })
  .strict();
const cache = new Map<string, ReturnType<typeof buildStudioExperiencePreview>>();
export async function GET(request: Request) {
  try {
    assertStudioRequest(request);
    const state = getStudioRuntime();
    const token = request.headers
      .get('cookie')
      ?.match(new RegExp(`(?:^|; )${STUDIO_SESSION_COOKIE}=([^;]+)`))?.[1];
    const actor = await state.auth.authenticate(token ? decodeURIComponent(token) : undefined);
    state.auth.require(actor, 'VIEW_CONTENT');
    const input = requestSchema.parse(Object.fromEntries(new URL(request.url).searchParams));
    const graph = testGraphFromSnapshot(await state.persistence.readSnapshot(), input.testId);
    if (!graph) return privateJson({ ok: false, message: '找不到此测试。' }, { status: 404 });
    const key = JSON.stringify([input, graph.test.revision]);
    let preview = cache.get(key);
    if (!preview) {
      preview = buildStudioExperiencePreview(graph, input.characterId, input.preference);
      if (cache.size >= 64) cache.delete(cache.keys().next().value!);
      cache.set(key, preview);
    }
    return privateJson({ ok: true, preview });
  } catch (error) {
    return safeRouteError(error);
  }
}
