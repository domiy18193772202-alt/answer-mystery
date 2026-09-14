import postgres from 'postgres';
import { requireLocalDatabaseUrl } from './database-url-guard.mjs';

const { raw, databaseName } = requireLocalDatabaseUrl({ requireTestName: false });
const client = postgres(raw, { max: 1, connect_timeout: 5 });
const expectedTables = [
  'anonymous_identities',
  'users',
  'auth_identities',
  'local_mock_credentials',
  'guest_session_credentials',
  'auth_session_credentials',
  'account_deletion_requests',
  'identity_claims',
  'identity_claim_requests',
  'test_attempts',
  'attempt_publication_bindings',
  'answers',
  'result_snapshots',
  'studio_admin_users',
  'studio_admin_sessions',
  'studio_assets',
  'studio_worlds',
  'studio_tests',
  'studio_global_dimensions',
  'studio_local_dimensions',
  'studio_test_dimension_weights',
  'studio_questions',
  'studio_options',
  'studio_option_weights',
  'studio_characters',
  'studio_test_characters',
  'studio_character_vectors',
  'studio_local_character_vectors',
  'studio_result_templates',
  'studio_commercial_configs',
  'studio_canonical_imports',
  'studio_content_pack_imports',
  'published_test_versions',
  'published_model_versions',
  'published_result_template_versions',
  'studio_publications',
  'studio_current_publications',
  'studio_audit_logs',
  'profile_snapshots',
  'profile_sources',
  'share_links',
  'referral_attributions',
  'reward_rules',
  'reward_ledger',
  'products',
  'offers',
  'orders',
  'payment_attempts',
  'entitlements',
  'analytics_events',
  'rate_limit_buckets',
];
const expectedTriggers = [
  'answers_completed_attempt_guard',
  'auth_session_credentials_identity_guard',
  'account_deletion_requests_immutable',
  'guest_session_credentials_identity_guard',
  'identity_claim_requests_immutable',
  'identity_claims_immutable',
  'result_snapshots_immutable',
  'result_snapshots_insert_guard',
  'test_attempts_state_guard',
  'published_test_versions_immutable',
  'published_model_versions_immutable',
  'published_result_template_versions_immutable',
  'studio_publications_immutable',
  'studio_canonical_imports_immutable',
  'studio_audit_logs_immutable',
  'studio_global_dimensions_immutable',
  'studio_publications_version_tuple_guard',
  'studio_current_publication_guard',
  'studio_option_weights_dimension_guard',
  'studio_test_dimension_weights_dimension_guard',
  'studio_tests_world_immutable',
  'studio_characters_world_immutable',
  'studio_test_characters_world_guard',
  'studio_local_character_vectors_scope_guard',
  'attempt_publication_bindings_current_guard',
  'attempt_publication_bindings_immutable',
  'studio_content_pack_imports_immutable',
  'reward_ledger_immutable',
  'profile_snapshots_immutable',
  'profile_sources_immutable',
  'share_links_immutable',
  'reward_ledger_guard',
  'orders_guard',
  'payment_attempts_guard',
  'entitlements_guard',
  'referrals_guard',
  'profile_source_guard',
  'public_share_guard',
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
    throw new Error(
      `Expected ${expectedTables.length} Answer Mystery tables, found ${tables.length}`,
    );
  }
  if (triggers.length !== expectedTriggers.length) {
    throw new Error(
      `Expected ${expectedTriggers.length} Answer Mystery triggers, found ${triggers.length}`,
    );
  }
  process.stdout.write(
    `DATABASE_CHECK=PASS database=${databaseName} host=loopback tables=${tables.length} triggers=${triggers.length}\n`,
  );
} finally {
  await client.end({ timeout: 5 });
}
