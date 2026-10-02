import type {
  AnonymousIdentity,
  Answer,
  AuthIdentity,
  AuthSessionCredential,
  GuestSessionCredential,
  IdentityClaim,
  LocalMockCredential,
  ResultSnapshot,
  TestAttempt,
  User,
  WebCredential,
} from '@answer-mystery/domain/cloud-identity';
import {
  anonymousIdentitySchema,
  answerSchema,
  authIdentitySchema,
  authSessionCredentialSchema,
  guestSessionCredentialSchema,
  identityClaimSchema,
  resultSnapshotV1Schema,
  testAttemptSchema,
  userSchema,
} from '@answer-mystery/schemas';
import {
  anonymousIdentities,
  answers,
  authIdentities,
  authSessionCredentials,
  guestSessionCredentials,
  identityClaims,
  localMockCredentials,
  webCredentials,
  resultSnapshots,
  testAttempts,
  users,
} from './schema';

function instant(value: Date): string {
  return value.toISOString();
}

function nullableInstant(value: Date | null): string | null {
  return value ? instant(value) : null;
}

export function anonymousIdentityFromRow(
  row: typeof anonymousIdentities.$inferSelect,
): AnonymousIdentity {
  return anonymousIdentitySchema.parse({
    ...row,
    createdAt: instant(row.createdAt),
    lastSeenAt: instant(row.lastSeenAt),
    expiresAt: instant(row.expiresAt),
  });
}

export function userFromRow(row: typeof users.$inferSelect): User {
  return userSchema.parse({ ...row, createdAt: instant(row.createdAt) });
}

export function authIdentityFromRow(row: typeof authIdentities.$inferSelect): AuthIdentity {
  return authIdentitySchema.parse({
    ...row,
    verifiedAt: instant(row.verifiedAt),
    createdAt: instant(row.createdAt),
    disabledAt: nullableInstant(row.disabledAt),
  });
}

export function localMockCredentialFromRow(
  row: typeof localMockCredentials.$inferSelect,
): LocalMockCredential {
  if (row.passwordHashAlgorithm !== 'scrypt-v1') {
    throw new Error('Unsupported local mock credential hash algorithm');
  }
  return {
    ...row,
    passwordHashAlgorithm: row.passwordHashAlgorithm,
    createdAt: instant(row.createdAt),
  };
}

export function webCredentialFromRow(row: typeof webCredentials.$inferSelect): WebCredential {
  if (
    row.passwordHashAlgorithm !== 'scrypt-v2-hmac-sha256' ||
    row.recoveryHashAlgorithm !== 'scrypt-v2-hmac-sha256'
  ) {
    throw new Error('Unsupported Web credential hash algorithm');
  }
  return {
    ...row,
    passwordHashAlgorithm: row.passwordHashAlgorithm,
    recoveryHashAlgorithm: row.recoveryHashAlgorithm,
    createdAt: instant(row.createdAt),
    updatedAt: instant(row.updatedAt),
  };
}

export function guestSessionCredentialFromRow(
  row: typeof guestSessionCredentials.$inferSelect,
): GuestSessionCredential {
  return guestSessionCredentialSchema.parse({
    ...row,
    createdAt: instant(row.createdAt),
    lastUsedAt: instant(row.lastUsedAt),
    expiresAt: instant(row.expiresAt),
    revokedAt: nullableInstant(row.revokedAt),
  });
}

export function authSessionCredentialFromRow(
  row: typeof authSessionCredentials.$inferSelect,
): AuthSessionCredential {
  return authSessionCredentialSchema.parse({
    ...row,
    createdAt: instant(row.createdAt),
    expiresAt: instant(row.expiresAt),
    revokedAt: nullableInstant(row.revokedAt),
  });
}

export function testAttemptFromRow(row: typeof testAttempts.$inferSelect): TestAttempt {
  return testAttemptSchema.parse({
    ...row,
    startedAt: instant(row.startedAt),
    completedAt: nullableInstant(row.completedAt),
  });
}

export function answerFromRow(row: typeof answers.$inferSelect): Answer {
  return answerSchema.parse({ ...row, answeredAt: instant(row.answeredAt) });
}

export function resultSnapshotFromRow(row: typeof resultSnapshots.$inferSelect): ResultSnapshot {
  return resultSnapshotV1Schema.parse({
    ...row,
    createdAt: instant(row.createdAt),
  });
}

export function identityClaimFromRow(row: typeof identityClaims.$inferSelect): IdentityClaim {
  return identityClaimSchema.parse({ ...row, completedAt: instant(row.completedAt) });
}

export const toDate = (value: string): Date => new Date(value);
export const toNullableDate = (value: string | null): Date | null =>
  value === null ? null : toDate(value);
