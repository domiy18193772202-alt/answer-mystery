export const SCHEMA17_RECOVERY_ENV_KEYS = Object.freeze([
  'ANSWER_MYSTERY_RECOVERY_MODE',
  'ANSWER_MYSTERY_RECOVERY_DATABASE_PORT',
]);

// This URL copy is only for validation; callers retain the original connection URL.
export function productionDatabaseValidationUrl(app, schema, values) {
  const database = new URL(values.DATABASE_URL);
  const recoveryMode = values.ANSWER_MYSTERY_RECOVERY_MODE;
  const recoveryPort = values.ANSWER_MYSTERY_RECOVERY_DATABASE_PORT;
  if (recoveryMode || recoveryPort) {
    for (const name of SCHEMA17_RECOVERY_ENV_KEYS)
      if (!values[name]) throw new Error(`RUNTIME_CONFIGURATION_REQUIRED:${name}`);
    if (
      app !== 'client' ||
      schema !== '0017' ||
      values.NODE_ENV !== 'production' ||
      values.ANSWER_MYSTERY_ENV !== 'PRODUCTION' ||
      recoveryMode !== 'SCHEMA17' ||
      recoveryPort !== '5433' ||
      values.ANSWER_MYSTERY_DATABASE_HOSTING !== 'SELF_HOSTED_SAME_HOST' ||
      database.hostname !== '127.0.0.1' ||
      !['', '5432', recoveryPort].includes(database.port)
    )
      throw new Error('INVALID_SCHEMA17_RECOVERY_DATABASE_CONFIGURATION');
    if (database.port === recoveryPort) database.port = '5432';
  } else if (database.port && database.port !== '5432') {
    throw new Error('PRODUCTION_DATABASE_PORT_REQUIRES_5432');
  }
  return database;
}
