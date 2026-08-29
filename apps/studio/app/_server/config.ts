import 'server-only';

export interface StudioServerConfig {
  readonly databaseUrl: string;
  readonly appOrigin: string;
  readonly clientOrigin: string;
  readonly environment: 'development' | 'test' | 'production';
  readonly mockAdminEnabled: boolean;
}

export function readStudioServerConfig(): StudioServerConfig {
  const environment =
    process.env.NODE_ENV === 'production'
      ? 'production'
      : process.env.NODE_ENV === 'test'
        ? 'test'
        : 'development';
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required for Studio server routes');
  const appOrigin = process.env.ANSWER_MYSTERY_STUDIO_ORIGIN ?? 'http://localhost:3001';
  const clientOrigin = process.env.ANSWER_MYSTERY_APP_ORIGIN ?? 'http://localhost:3000';
  const clientUrl = new URL(clientOrigin);
  if (
    !['http:', 'https:'].includes(clientUrl.protocol) ||
    clientUrl.origin !== clientOrigin ||
    clientUrl.username ||
    clientUrl.password
  )
    throw new Error('Client preview requires an exact public origin');
  const mockAdminEnabled =
    environment !== 'production' && process.env.ANSWER_MYSTERY_STUDIO_MOCK_ADMIN !== 'false';
  if (environment === 'production' && process.env.ANSWER_MYSTERY_STUDIO_MOCK_ADMIN === 'true') {
    throw new Error('Mock Studio Admin cannot be enabled in production');
  }
  return { databaseUrl, appOrigin, clientOrigin, environment, mockAdminEnabled };
}
