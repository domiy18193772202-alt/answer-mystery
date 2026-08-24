import postgres from 'postgres';
import { requireLocalDatabaseUrl } from './database-url-guard.mjs';

const { raw, databaseName } = requireLocalDatabaseUrl({ requireTestName: false });
const client = postgres(raw, { max: 1, connect_timeout: 5 });
const expectedTables = [
  'anonymous_identities',
  'users',
  'auth_identities',
  'guest_session_credentials',
  'auth_session_credentials',
  'identity_claims',
  'identity_claim_requests',
  'test_attempts',
  'answers',
  'result_snapshots',
];
const expectedTriggers = [
  'answers_completed_attempt_guard',
  'auth_session_credentials_identity_guard',
  'guest_session_credentials_identity_guard',
  'identity_claim_requests_immutable',
  'identity_claims_immutable',
  'result_snapshots_immutable',
  'result_snapshots_insert_guard',
  'test_attempts_state_guard',
];

try {
  const tables = await client`
    select table_name
    from information_schema.tables
    where table_schema = 'public' and table_name = any(${expectedTables})
    order by table_name
  `;
  const triggers = await client`
    select trigger_name
    from information_schema.triggers
    where event_object_schema = 'public' and trigger_name = any(${expectedTriggers})
    group by trigger_name
    order by trigger_name
  `;
  if (tables.length !== expectedTables.length) {
    throw new Error(`Expected ${expectedTables.length} Gate 3C tables, found ${tables.length}`);
  }
  if (triggers.length !== expectedTriggers.length) {
    throw new Error(
      `Expected ${expectedTriggers.length} Gate 3C triggers, found ${triggers.length}`,
    );
  }
  process.stdout.write(
    `DATABASE_CHECK=PASS database=${databaseName} host=loopback tables=${tables.length} triggers=${triggers.length}\n`,
  );
} finally {
  await client.end({ timeout: 5 });
}
