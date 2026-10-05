export const OPERATOR_ISSUER: string;
export const OPERATOR_STUDIO_ORIGIN: string;
export const OPERATOR_GATEWAY_ORIGIN: string;
export function operatorLoopbackAccess(
  values: Readonly<Record<string, string | undefined>>,
): boolean;
