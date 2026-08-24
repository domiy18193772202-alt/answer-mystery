import postgres from 'postgres';
import { requireLocalDatabaseUrl } from './database-url-guard.mjs';

const { raw, databaseName } = requireLocalDatabaseUrl({ requireTestName: true });
const client = postgres(raw, { max: 1, connect_timeout: 5 });

try {
  await client.unsafe(`
    truncate table
      identity_claim_requests,
      answers,
      result_snapshots,
      test_attempts,
      auth_session_credentials,
      guest_session_credentials,
      identity_claims,
      auth_identities,
      users,
      anonymous_identities
    restart identity cascade
  `);
  process.stdout.write(`TEST_DATABASE_RESET=PASS database=${databaseName} host=loopback\n`);
} finally {
  await client.end({ timeout: 5 });
}
