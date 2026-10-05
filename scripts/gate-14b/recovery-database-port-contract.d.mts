export const SCHEMA17_RECOVERY_ENV_KEYS: readonly string[];
export function productionDatabaseValidationUrl(
  app: string,
  schema: string,
  values: {
    readonly NODE_ENV?: string;
    readonly ANSWER_MYSTERY_ENV?: string;
    readonly DATABASE_URL?: string;
    readonly ANSWER_MYSTERY_DATABASE_HOSTING?: string;
    readonly ANSWER_MYSTERY_RECOVERY_MODE?: string;
    readonly ANSWER_MYSTERY_RECOVERY_DATABASE_PORT?: string;
  },
): URL;
