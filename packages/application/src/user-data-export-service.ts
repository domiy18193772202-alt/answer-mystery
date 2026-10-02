import {
  USER_DATA_EXPORT_SCHEMA_VERSION,
  type UserDataExportDocument,
  type UserDataExportReader,
  type UserDataExportRecords,
} from '@answer-mystery/domain/cloud-identity';

export type UserDataExportErrorCode =
  'AUTH_REQUIRED' | 'ACCOUNT_UNAVAILABLE' | 'PAYLOAD_LIMIT_EXCEEDED' | 'PERSISTENCE_UNAVAILABLE';

export class UserDataExportApplicationError extends Error {
  readonly retryable: boolean;

  constructor(readonly code: UserDataExportErrorCode) {
    super('The user data export could not be completed');
    this.name = 'UserDataExportApplicationError';
    this.retryable = code === 'PERSISTENCE_UNAVAILABLE';
  }
}

export interface UserDataExportPrincipal {
  readonly userId: string;
}

export interface UserDataExportReceipt {
  readonly document: UserDataExportDocument;
  readonly serialized: string;
  readonly byteLength: number;
  readonly filename: string;
  readonly counts: Readonly<Record<ExportCollectionName, number>>;
}

export interface UserDataExportService {
  exportFor(principal: UserDataExportPrincipal | null): Promise<UserDataExportReceipt>;
}

export interface UserDataExportServiceOptions {
  readonly reader: UserDataExportReader;
  readonly now?: () => string;
  readonly maximumRecordsPerCollection?: number;
  readonly maximumPayloadBytes?: number;
}

const EXPORT_COLLECTION_NAMES = [
  'authIdentities',
  'authSessions',
  'webCredentialProfiles',
  'claims',
  'attempts',
  'answers',
  'resultSnapshots',
  'profileSnapshots',
  'profileSources',
  'shares',
  'referrals',
  'analyticsEvents',
  'orders',
  'paymentMetadata',
  'rewardLedger',
  'entitlements',
  'accountLifecycle',
] as const;

type ExportCollectionName = (typeof EXPORT_COLLECTION_NAMES)[number];

function collectionCounts(
  records: UserDataExportRecords,
): Readonly<Record<ExportCollectionName, number>> {
  return Object.fromEntries(
    EXPORT_COLLECTION_NAMES.map((name) => [name, records[name].length]),
  ) as unknown as Readonly<Record<ExportCollectionName, number>>;
}

function datePart(instant: string): string {
  const timestamp = Date.parse(instant);
  if (Number.isNaN(timestamp)) throw new UserDataExportApplicationError('PERSISTENCE_UNAVAILABLE');
  return new Date(timestamp).toISOString().slice(0, 10);
}

export function createUserDataExportService(
  options: UserDataExportServiceOptions,
): UserDataExportService {
  const maximumRecordsPerCollection = options.maximumRecordsPerCollection ?? 10_000;
  const maximumPayloadBytes = options.maximumPayloadBytes ?? 5 * 1024 * 1024;
  const now = options.now ?? (() => new Date().toISOString());
  if (!Number.isSafeInteger(maximumRecordsPerCollection) || maximumRecordsPerCollection < 1) {
    throw new Error('maximumRecordsPerCollection must be a positive safe integer');
  }
  if (!Number.isSafeInteger(maximumPayloadBytes) || maximumPayloadBytes < 1024) {
    throw new Error('maximumPayloadBytes must be a safe integer of at least 1024 bytes');
  }

  return {
    async exportFor(principal) {
      if (!principal) throw new UserDataExportApplicationError('AUTH_REQUIRED');
      let records: UserDataExportRecords | undefined;
      try {
        records = await options.reader.readUserData(principal.userId, {
          maximumRecordsPerCollection,
        });
      } catch (error) {
        if (error instanceof UserDataExportApplicationError) throw error;
        throw new UserDataExportApplicationError('PERSISTENCE_UNAVAILABLE');
      }
      if (!records) throw new UserDataExportApplicationError('ACCOUNT_UNAVAILABLE');
      const counts = collectionCounts(records);
      if (Object.values(counts).some((count) => count > maximumRecordsPerCollection)) {
        throw new UserDataExportApplicationError('PAYLOAD_LIMIT_EXCEEDED');
      }
      const generatedAt = now();
      const document: UserDataExportDocument = {
        schemaVersion: USER_DATA_EXPORT_SCHEMA_VERSION,
        kind: 'ANSWER_MYSTERY_USER_DATA',
        generatedAt,
        data: records,
      };
      const serialized = `${JSON.stringify(document, null, 2)}\n`;
      const byteLength = new TextEncoder().encode(serialized).byteLength;
      if (byteLength > maximumPayloadBytes) {
        throw new UserDataExportApplicationError('PAYLOAD_LIMIT_EXCEEDED');
      }
      return {
        document,
        serialized,
        byteLength,
        filename: `answer-mystery-data-${datePart(generatedAt)}.json`,
        counts,
      };
    },
  };
}
