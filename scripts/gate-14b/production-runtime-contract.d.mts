export const CLIENT_REQUIRED_ENV_KEYS: readonly string[];
export const STUDIO_REQUIRED_ENV_KEYS: readonly string[];
export function productionRuntimeContract(
  app: string,
  schema: string,
  values?: Readonly<Record<string, string | undefined>>,
): {
  app: string;
  schema: string;
  bind: string;
  port: number;
  ssl: false | 'verify-full';
  requiredEnvKeys: readonly string[];
  adminReadiness: string;
};
