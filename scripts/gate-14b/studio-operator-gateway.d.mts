import type { KeyObject } from 'node:crypto';
import type { Server } from 'node:http';
export function createOperatorGateway(options: {
  privateKey: KeyObject;
  stateDirectory: string;
  bootstrapEnabled?: () => boolean;
  log?: (entry: Record<string, unknown>) => void;
  now?: () => number;
}): { publicServer: Server; operatorServer: Server; keyId: string; keyFingerprint: string };
export function operatorCommand(
  socketPath: string,
  path: string,
  value: Record<string, unknown>,
): Promise<Record<string, unknown>>;
