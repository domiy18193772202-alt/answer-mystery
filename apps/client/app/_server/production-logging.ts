import { randomUUID } from 'node:crypto';
import type { NextRequest } from 'next/server';
import type { ServerLogLevel } from './config';

const LEVEL_ORDER: Readonly<Record<ServerLogLevel, number>> = {
  debug: 10,
  info: 20,
  warn: 30,
  error: 40,
};

const REDACTED = '[REDACTED]';
const SENSITIVE_KEY =
  /(?:authorization|appsecret|secret|sessionkey|sessiontoken|guesttoken|recoverykey|token|databaseurl|password|privatekey|answers|profile)/i;

function normalizedKey(key: string): string {
  return key.replace(/[^a-z0-9]/gi, '').toLowerCase();
}

export function redactProductionLogValue(value: unknown, key = '', depth = 0): unknown {
  if (SENSITIVE_KEY.test(normalizedKey(key)) || normalizedKey(key) === 'code') return REDACTED;
  if (depth >= 5) return '[TRUNCATED]';
  if (value === null || typeof value === 'boolean' || typeof value === 'number') return value;
  if (typeof value === 'string') return value.length <= 512 ? value : `${value.slice(0, 512)}…`;
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((entry) => redactProductionLogValue(entry, key, depth + 1));
  }
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .slice(0, 50)
        .map(([entryKey, entryValue]) => [
          entryKey,
          redactProductionLogValue(entryValue, entryKey, depth + 1),
        ]),
    );
  }
  return String(value);
}

export function requestCorrelationId(request: NextRequest): string {
  const supplied = request.headers.get('x-request-id')?.trim() ?? '';
  return /^[A-Za-z0-9._:-]{8,128}$/.test(supplied) ? supplied : randomUUID();
}

export interface ProductionLogger {
  record(level: ServerLogLevel, event: string, fields?: Readonly<Record<string, unknown>>): void;
  /** Flush boundary for process owners whose log transport buffers writes. */
  flush(): Promise<void>;
}

export function createProductionLogger(
  minimumLevel: ServerLogLevel,
  write: (serialized: string) => void = (serialized) => console.log(serialized),
): ProductionLogger {
  return {
    record(level, event, fields = {}) {
      if (LEVEL_ORDER[level] < LEVEL_ORDER[minimumLevel]) return;
      const redactedFields = redactProductionLogValue(fields) as Record<string, unknown>;
      write(
        JSON.stringify({
          timestamp: new Date().toISOString(),
          level,
          event,
          ...redactedFields,
        }),
      );
    },
    async flush() {},
  };
}

export function safeErrorCategory(error: unknown): string {
  if (!(error instanceof Error)) return 'unknown_error';
  if ('code' in error && typeof error.code === 'string' && /^[A-Z0-9_]{2,64}$/.test(error.code)) {
    return error.code.toLowerCase();
  }
  return error.name === 'Error' ? 'internal_error' : error.name.toLowerCase();
}
