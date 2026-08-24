const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

export function requireLocalDatabaseUrl({ requireTestName }) {
  const raw = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
  if (!raw) throw new Error('TEST_DATABASE_URL or DATABASE_URL is required');

  const url = new URL(raw);
  if (url.protocol !== 'postgres:' && url.protocol !== 'postgresql:') {
    throw new Error('Only PostgreSQL URLs are accepted');
  }
  if (!LOOPBACK_HOSTS.has(url.hostname.toLowerCase())) {
    throw new Error('Gate 3C local database scripts refuse non-loopback hosts');
  }
  const databaseName = decodeURIComponent(url.pathname.replace(/^\//, ''));
  if (!databaseName.toLowerCase().includes('answer_mystery')) {
    throw new Error('Database name must contain answer_mystery');
  }
  if (requireTestName && !databaseName.toLowerCase().includes('test')) {
    throw new Error('Destructive test reset requires a database name containing test');
  }
  return { raw, databaseName };
}
