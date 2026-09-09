import type { NextRequest } from 'next/server';
import type { AttemptPrincipal } from '@answer-mystery/application';
import type { GrowthOwner } from '@answer-mystery/domain/growth';
import type { RuntimeAttemptOwner } from '../../_server/attempt-record';
import { HttpBoundaryError } from '../../_server/http';
import { jsonNoStore } from '../../_server/route-support';
import { getServerRuntime, type ServerRuntime } from '../../_server/runtime';

const MINIAPP_CLIENT_HEADER = 'wechat-miniapp-v1';

export function requireMiniappClient(request: NextRequest): void {
  if (request.headers.get('x-answer-mystery-miniapp') !== MINIAPP_CLIENT_HEADER) {
    throw new HttpBoundaryError(403, 'miniapp_client_required');
  }
}

export function miniappGuestToken(request: NextRequest): string | undefined {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('Guest ')) return undefined;
  const token = authorization.slice('Guest '.length);
  return /^[A-Za-z0-9_-]{43,128}$/.test(token) ? token : undefined;
}

export function miniappWeChatToken(request: NextRequest): string | undefined {
  const authorization = request.headers.get('authorization');
  if (!authorization?.startsWith('WeChat ')) return undefined;
  const token = authorization.slice('WeChat '.length);
  return /^[A-Za-z0-9_-]{43,128}$/.test(token) ? token : undefined;
}

export interface MiniappAuthority {
  readonly runtime: ServerRuntime;
  readonly principal: AttemptPrincipal;
  readonly owner: GrowthOwner;
  readonly rateSubject: string;
}

export async function resolveMiniappAuthority(request: NextRequest): Promise<MiniappAuthority> {
  requireMiniappClient(request);
  const runtime = getServerRuntime();
  const wechatToken = miniappWeChatToken(request);
  if (wechatToken) {
    const principal = await runtime.wechatIdentity.resolveSession(wechatToken);
    if (!principal) throw new HttpBoundaryError(401, 'identity_unavailable');
    return {
      runtime,
      principal: { kind: 'user', userId: principal.userId },
      owner: { kind: 'user', id: principal.userId },
      rateSubject: `user:${principal.userId}`,
    };
  }
  const resolved = await runtime.guestSessions.resolve(miniappGuestToken(request));
  return {
    runtime,
    principal: { kind: 'anonymous', anonymousIdentityId: resolved.anonymousIdentity.id },
    owner: { kind: 'anonymous', id: resolved.anonymousIdentity.id },
    rateSubject: `guest:${resolved.credential.id}`,
  };
}

export function miniappAttemptOwner(authority: MiniappAuthority): RuntimeAttemptOwner {
  return authority.owner.kind === 'user'
    ? { kind: 'user', id: authority.owner.id }
    : { kind: 'guest', id: authority.owner.id };
}

export function miniappJson(body: unknown, status = 200) {
  const response = jsonNoStore(body, { status });
  response.headers.set('Cache-Control', 'private, no-store, max-age=0');
  response.headers.set('X-Content-Type-Options', 'nosniff');
  return response;
}
