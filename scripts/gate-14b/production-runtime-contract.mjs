import {
  requireProductionStatusUrl,
  productionDatabaseSslOption,
} from '../../packages/database/scripts/migration-support.mjs';

export const CLIENT_REQUIRED_ENV_KEYS = [
  'ANSWER_MYSTERY_APP_ORIGIN',
  'ANSWER_MYSTERY_API_ORIGIN',
  'ANSWER_MYSTERY_ASSET_BASE_URL',
  'ANSWER_MYSTERY_PERSISTENCE_PROVIDER',
  'GUEST_SESSION_HMAC_KEYS',
  'GUEST_SESSION_HMAC_CURRENT_VERSION',
  'AUTH_SESSION_HMAC_KEYS',
  'AUTH_SESSION_HMAC_CURRENT_VERSION',
  'WEB_CREDENTIAL_AUTH_ENABLED',
  'WEB_CREDENTIAL_PEPPER',
  'ANSWER_MYSTERY_RATE_LIMIT_HMAC_KEY',
  'ANSWER_MYSTERY_RATE_LIMIT_STORE',
  'ANSWER_MYSTERY_INSTANCE_COUNT',
  'ANSWER_MYSTERY_DISTRIBUTED_MODE',
  'AUTH_PROVIDER',
  'WECHAT_LOGIN_ENABLED',
  'ANSWER_MYSTERY_LEGAL_OPERATOR_NAME',
  'ANSWER_MYSTERY_SUPPORT_EMAIL',
  'ANSWER_MYSTERY_POLICY_EFFECTIVE_DATE',
];
export const STUDIO_REQUIRED_ENV_KEYS = [
  'ANSWER_MYSTERY_STUDIO_ORIGIN',
  'ANSWER_MYSTERY_APP_ORIGIN',
  'ANSWER_MYSTERY_STUDIO_MOCK_ADMIN',
  'ANSWER_MYSTERY_STUDIO_IDENTITY_PROVIDER',
  'STUDIO_IDENTITY_ISSUER',
  'STUDIO_IDENTITY_LOGIN_URL',
  'STUDIO_IDENTITY_KEY_ID',
  'STUDIO_IDENTITY_PUBLIC_KEY',
];

export function productionRuntimeContract(app, schema, values = process.env) {
  if (!['client', 'studio'].includes(app) || !['0017', '0018'].includes(schema))
    throw new Error('INVALID_RUNTIME_TARGET');
  const common = [
    'NODE_ENV',
    'ANSWER_MYSTERY_ENV',
    'DATABASE_URL',
    'ANSWER_MYSTERY_DATABASE_HOSTING',
    'HOSTNAME',
    'PORT',
    'PAYMENT_PROVIDER',
    'LOG_LEVEL',
    'ANSWER_MYSTERY_TRUST_PROXY',
    'ANSWER_MYSTERY_REVIEW_APIS_ENABLED',
    'ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED',
  ];
  const recoveryMode = values.ANSWER_MYSTERY_RECOVERY_MODE;
  const recoveryPort = values.ANSWER_MYSTERY_RECOVERY_DATABASE_PORT;
  const recoveryWeb = !!(recoveryMode || recoveryPort);
  const recoveryStudio = app === 'studio' && schema === '0017';
  const required = [
    ...common,
    ...(recoveryWeb
      ? ['ANSWER_MYSTERY_RECOVERY_MODE', 'ANSWER_MYSTERY_RECOVERY_DATABASE_PORT']
      : []),
    ...(app === 'client'
      ? CLIENT_REQUIRED_ENV_KEYS
      : recoveryStudio
        ? [
            'ANSWER_MYSTERY_STUDIO_ORIGIN',
            'ANSWER_MYSTERY_APP_ORIGIN',
            'ANSWER_MYSTERY_STUDIO_MOCK_ADMIN',
            'STUDIO_RECOVERY_MODE',
          ]
        : STUDIO_REQUIRED_ENV_KEYS),
  ];
  for (const name of required)
    if (!values[name]) throw new Error(`RUNTIME_CONFIGURATION_REQUIRED:${name}`);
  if (
    values.NODE_ENV !== 'production' ||
    values.ANSWER_MYSTERY_ENV !== 'PRODUCTION' ||
    values.HOSTNAME !== '127.0.0.1' ||
    !/^[1-9][0-9]{3,4}$/.test(values.PORT) ||
    Number(values.PORT) > 65535 ||
    Number(values.PORT) < 1024 ||
    values.PAYMENT_PROVIDER !== 'disabled' ||
    values.LOG_LEVEL === 'debug' ||
    !['info', 'warn', 'error'].includes(values.LOG_LEVEL) ||
    values.ANSWER_MYSTERY_TRUST_PROXY !== '1' ||
    values.ANSWER_MYSTERY_REVIEW_APIS_ENABLED !== 'false' ||
    values.ANSWER_MYSTERY_TEST_CREDENTIALS_ENABLED !== 'false' ||
    [
      'MOCK_AUTH_SESSION_SECRET',
      'ANSWER_MYSTERY_STUDIO_INTERACTIVE_PREVIEW',
      'STUDIO_PREVIEW_STATE_PATH',
      'ANSWER_MYSTERY_STUDIO_BYPASS_AUTH',
      'ANSWER_MYSTERY_STUDIO_DEMO_DATA',
    ].some((name) => !!values[name])
  )
    throw new Error('UNSAFE_PRODUCTION_RUNTIME_CONFIGURATION');
  for (const name of [
    'ANSWER_MYSTERY_APP_ORIGIN',
    ...(app === 'client'
      ? ['ANSWER_MYSTERY_API_ORIGIN', 'ANSWER_MYSTERY_ASSET_BASE_URL']
      : ['ANSWER_MYSTERY_STUDIO_ORIGIN']),
  ]) {
    const origin = new URL(values[name]);
    if (
      origin.protocol !== 'https:' ||
      origin.origin !== values[name] ||
      origin.username ||
      origin.password ||
      /localhost|^127\.|example|placeholder|\.invalid$|\.test$/i.test(origin.hostname)
    )
      throw new Error('INVALID_PRODUCTION_RUNTIME_ORIGIN');
  }
  if (
    app === 'client' &&
    (values.ANSWER_MYSTERY_PERSISTENCE_PROVIDER !== 'postgres' ||
      values.ANSWER_MYSTERY_RATE_LIMIT_STORE !== 'postgres' ||
      values.AUTH_PROVIDER !== 'disabled' ||
      values.WEB_CREDENTIAL_AUTH_ENABLED !== 'true' ||
      values.WECHAT_LOGIN_ENABLED !== 'false')
  )
    throw new Error('INVALID_WEB_PRODUCTION_PROVIDER_CONTRACT');
  if (
    app === 'studio' &&
    (values.ANSWER_MYSTERY_STUDIO_MOCK_ADMIN !== 'false' ||
      (recoveryStudio
        ? values.STUDIO_RECOVERY_MODE !== 'READ_ONLY'
        : values.ANSWER_MYSTERY_STUDIO_IDENTITY_PROVIDER !== 'signed_gateway'))
  )
    throw new Error('STUDIO_ADMIN_IDENTITY_NOT_READY');
  const database = new URL(values.DATABASE_URL);
  if (database.username !== 'answer_mystery_app') throw new Error('INVALID_RUNTIME_DATABASE_ROLE');
  if (recoveryWeb) {
    if (
      app !== 'client' ||
      schema !== '0017' ||
      recoveryMode !== 'SCHEMA17' ||
      recoveryPort !== '5433' ||
      values.ANSWER_MYSTERY_DATABASE_HOSTING !== 'SELF_HOSTED_SAME_HOST' ||
      database.hostname !== '127.0.0.1' ||
      !['', '5432', recoveryPort].includes(database.port)
    )
      throw new Error('INVALID_SCHEMA17_RECOVERY_DATABASE_CONFIGURATION');
    // Validate a copy with the canonical port; the actual connection URL stays unchanged.
    // Every other production database restriction still applies to recovery Web.
    if (database.port === recoveryPort) database.port = '5432';
  }
  database.username = 'answer_mystery_migrator';
  const migrationValues = { ...values, DATABASE_URL: database.href };
  requireProductionStatusUrl(migrationValues);
  return {
    app,
    schema,
    bind: values.HOSTNAME,
    port: Number(values.PORT),
    ssl: productionDatabaseSslOption(migrationValues),
    requiredEnvKeys: required,
    adminReadiness: recoveryStudio
      ? 'NOT_READY_LOCKED_SCHEMA17_HAS_NO_FORMAL_PROVIDER'
      : app === 'studio'
        ? 'CONTRACT_CONFIGURED_EXTERNAL_INTEGRATION_PENDING'
        : 'N/A',
  };
}
