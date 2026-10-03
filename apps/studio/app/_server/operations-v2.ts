import 'server-only';
import { getStudioRuntime } from './runtime';
import { STUDIO_SESSION_COOKIE } from './http';
export function studioToken(request: Request) {
  return request.headers
    .get('cookie')
    ?.match(new RegExp(`(?:^|; )${STUDIO_SESSION_COOKIE}=([^;]+)`))?.[1];
}
export function localReviewLoginEnabled() {
  const config = getStudioRuntime().config;
  if (!config.databaseUrl) return false;
  const db = new URL(config.databaseUrl);
  return (
    config.environment === 'development' &&
    config.mockAdminEnabled &&
    process.env.ANSWER_MYSTERY_ENV === 'LOCAL_REVIEW' &&
    db.hostname === '127.0.0.1' &&
    db.pathname === '/answer_mystery_gate14b_test'
  );
}
