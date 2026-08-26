/**
 * Gate 5 — Cross-bundle application-error regression.
 *
 * Next.js dev-mode webpack compiles each page/route bundle with its own
 * instantiation of shared workspace packages (@answer-mystery/*), so an
 * application error thrown by the global runtime singleton can be a DIFFERENT
 * class identity than the one imported by the route bundle. `instanceof`
 * therefore fails, and the HTTP contract must be derived from the stable
 * application-error identity (name + code) — never from "any Error".
 *
 * These tests simulate a foreign module identity by constructing local classes
 * with the same stable `name` (and `code`) but a different class, then assert
 * that the route error mapping still returns the intended HTTP contract.
 */

import {
  ApplicationRateLimitError,
  GuestSessionError,
  UserArchiveApplicationError,
} from '@answer-mystery/application';
import { CloudIdentityRepositoryError } from '@answer-mystery/domain/cloud-identity';
import { describe, expect, it } from 'vitest';
import { ZodError } from 'zod';
import {
  isGuestSessionError,
  routeErrorResponse,
} from '../../apps/client/app/_server/route-support';
import { safeRouteError } from '../../apps/studio/app/_server/http';

/** GuestSessionError-like error from a DIFFERENT module identity. */
class ForeignGuestSessionError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`Foreign guest session error: ${code}`);
    this.name = 'GuestSessionError';
    this.code = code;
  }
}

class ForeignApplicationRateLimitError extends Error {
  readonly code: unknown;
  constructor(code: unknown = 'RATE_LIMITED') {
    super('Foreign rate limit error');
    this.name = 'ApplicationRateLimitError';
    this.code = code;
  }
}

class ForeignAnonymousAttemptApplicationError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`Foreign anonymous attempt error: ${code}`);
    this.name = 'AnonymousAttemptApplicationError';
    this.code = code;
  }
}

class ForeignStudioApplicationError extends Error {
  readonly code: string;
  constructor(code: string) {
    super(`Foreign studio application error: ${code}`);
    this.name = 'StudioApplicationError';
    this.code = code;
  }
}

class ForeignStudioRepositoryError extends Error {
  readonly code: string;
  constructor(code = 'UNAVAILABLE') {
    super('Foreign studio repository error');
    this.name = 'StudioRepositoryError';
    this.code = code;
  }
}

class ForeignUserArchiveApplicationError extends Error {
  readonly code: unknown;
  readonly retryable: unknown;
  constructor(code: unknown, retryable: unknown) {
    super('Foreign user archive error');
    this.name = 'UserArchiveApplicationError';
    this.code = code;
    this.retryable = retryable;
  }
}

class ForeignCloudIdentityRepositoryError extends Error {
  readonly code: unknown;
  readonly retryable: unknown;
  constructor(code: unknown, retryable: unknown) {
    super('Foreign cloud identity repository error');
    this.name = 'CloudIdentityRepositoryError';
    this.code = code;
    this.retryable = retryable;
  }
}

class ForeignIdentityClaimApplicationError extends Error {
  readonly code: unknown;
  readonly retryable: unknown;
  constructor(code: unknown, retryable: unknown) {
    super('Foreign identity claim error');
    this.name = 'IdentityClaimApplicationError';
    this.code = code;
    this.retryable = retryable;
  }
}

class ForeignZodError extends Error {
  readonly issues: unknown[];
  constructor(issues: unknown[] = [{ code: 'custom', message: 'foreign', path: [] }]) {
    super('Foreign zod error');
    this.name = 'ZodError';
    this.issues = issues;
  }
}

describe('hardened cross-bundle discriminant — isGuestSessionError', () => {
  it('accepts a real GuestSessionError instance', () => {
    expect(isGuestSessionError(new GuestSessionError('GUEST_TOKEN_UNKNOWN', 'x'))).toBe(true);
  });

  it('accepts a foreign GuestSessionError identity with a legitimate code', () => {
    expect(isGuestSessionError(new ForeignGuestSessionError('GUEST_TOKEN_UNKNOWN'))).toBe(true);
  });

  it('rejects the same stable name with NO code', () => {
    const fake = new Error('fake guest');
    fake.name = 'GuestSessionError';
    expect(isGuestSessionError(fake)).toBe(false);
  });

  it('rejects the same stable name with an INVALID code', () => {
    expect(isGuestSessionError(new ForeignGuestSessionError('BOGUS_CODE'))).toBe(false);
  });

  it('rejects a plain object carrying only the stable name', () => {
    expect(isGuestSessionError({ name: 'GuestSessionError' })).toBe(false);
  });

  it('rejects a plain object even when it copies name, message, and a legitimate code', () => {
    expect(
      isGuestSessionError({
        name: 'GuestSessionError',
        message: 'copied fields',
        code: 'GUEST_TOKEN_UNKNOWN',
      }),
    ).toBe(false);
  });

  it('rejects malformed relevant fields on an Error instance', () => {
    const malformed = new ForeignGuestSessionError('GUEST_TOKEN_UNKNOWN');
    Object.defineProperty(malformed, 'message', { value: 42 });
    expect(isGuestSessionError(malformed)).toBe(false);
  });

  it('rejects null/undefined/non-objects', () => {
    expect(isGuestSessionError(null)).toBe(false);
    expect(isGuestSessionError(undefined)).toBe(false);
    expect(isGuestSessionError(42)).toBe(false);
    expect(isGuestSessionError('GuestSessionError')).toBe(false);
  });
});

describe('client routeErrorResponse — cross-bundle identity mapping', () => {
  it('maps a foreign GuestSessionError identity to 401 guest_session_unavailable', async () => {
    const response = routeErrorResponse(new ForeignGuestSessionError('GUEST_TOKEN_UNKNOWN'));
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toEqual({ error: 'guest_session_unavailable' });
  });

  it('keeps the GUEST_SESSION_REPOSITORY_FAILURE branch inside the foreign identity', async () => {
    const response = routeErrorResponse(
      new ForeignGuestSessionError('GUEST_SESSION_REPOSITORY_FAILURE'),
    );
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toEqual({
      error: 'persistence_unavailable',
      retryable: true,
    });
  });

  it('maps a foreign ApplicationRateLimitError identity to 429 rate_limited', async () => {
    const response = routeErrorResponse(new ForeignApplicationRateLimitError());
    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({ error: 'rate_limited', retryable: true });
  });

  it('maps legitimate local fixed-code and retryable-field errors', async () => {
    const rateResponse = routeErrorResponse(new ApplicationRateLimitError());
    expect(rateResponse.status).toBe(429);

    const archiveResponse = routeErrorResponse(
      new UserArchiveApplicationError('PERSISTENCE_UNAVAILABLE'),
    );
    expect(archiveResponse.status).toBe(503);
    await expect(archiveResponse.json()).resolves.toEqual({
      error: 'archive_unavailable',
      retryable: true,
    });

    const repositoryResponse = routeErrorResponse(
      new CloudIdentityRepositoryError('TRANSACTION_RETRYABLE', 'retry'),
    );
    expect(repositoryResponse.status).toBe(503);
  });

  it('maps a foreign AnonymousAttemptApplicationError TEST_NOT_AVAILABLE to 409 test_not_available', async () => {
    const response = routeErrorResponse(
      new ForeignAnonymousAttemptApplicationError('TEST_NOT_AVAILABLE'),
    );
    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toEqual({ error: 'test_not_available' });
  });

  it('maps the other credible foreign application errors using their full stable fields', async () => {
    const archiveResponse = routeErrorResponse(
      new ForeignUserArchiveApplicationError('PERSISTENCE_UNAVAILABLE', true),
    );
    expect(archiveResponse.status).toBe(503);
    await expect(archiveResponse.json()).resolves.toEqual({
      error: 'archive_unavailable',
      retryable: true,
    });

    const repositoryResponse = routeErrorResponse(
      new ForeignCloudIdentityRepositoryError('TRANSACTION_RETRYABLE', true),
    );
    expect(repositoryResponse.status).toBe(503);

    const claimResponse = routeErrorResponse(
      new ForeignIdentityClaimApplicationError('CLAIM_CONFLICT', false),
    );
    expect(claimResponse.status).toBe(409);
    await expect(claimResponse.json()).resolves.toEqual({ error: 'claim_unavailable' });
  });

  it('does NOT reduce matching to "any Error": a plain Error stays server_error 500', async () => {
    const response = routeErrorResponse(new Error('boom'));
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'server_error' });
  });

  it('does NOT let an unknown-named error masquerade as a known application error', async () => {
    class UnrelatedError extends Error {
      readonly code = 'GUEST_TOKEN_UNKNOWN';
      constructor() {
        super('unrelated');
        this.name = 'SomeUnrelatedError';
      }
    }
    const response = routeErrorResponse(new UnrelatedError());
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'server_error' });
  });

  it('keeps the same name with NO code at server_error 500', async () => {
    const fake = new Error('fake guest');
    fake.name = 'GuestSessionError';
    const response = routeErrorResponse(fake);
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'server_error' });
  });

  it('keeps the same name with an INVALID code at server_error 500', async () => {
    const response = routeErrorResponse(new ForeignGuestSessionError('BOGUS_CODE'));
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'server_error' });
  });

  it('rejects wrong or malformed fields for every other structured Client error', async () => {
    const candidates = [
      new ForeignApplicationRateLimitError('NOT_RATE_LIMITED'),
      new ForeignAnonymousAttemptApplicationError('NOT_A_REAL_CODE'),
      new ForeignUserArchiveApplicationError('PERSISTENCE_UNAVAILABLE', 'yes'),
      new ForeignCloudIdentityRepositoryError('TRANSACTION_RETRYABLE', undefined),
      new ForeignIdentityClaimApplicationError('CLAIM_CONFLICT', 1),
    ];

    for (const candidate of candidates) {
      const response = routeErrorResponse(candidate);
      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toEqual({ error: 'server_error' });
    }
  });

  it('keeps a plain object with only { name: "GuestSessionError" } at server_error 500', async () => {
    const response = routeErrorResponse({ name: 'GuestSessionError' });
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'server_error' });
  });

  it('keeps a plain object with only { name: "ApplicationRateLimitError" } at server_error 500', async () => {
    const response = routeErrorResponse({ name: 'ApplicationRateLimitError' });
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'server_error' });
  });

  it('keeps a name-only real ApplicationRateLimitError-shaped Error at server_error 500', async () => {
    const fake = new Error('fake rate limit');
    fake.name = 'ApplicationRateLimitError';
    const response = routeErrorResponse(fake);
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toEqual({ error: 'server_error' });
  });
});

describe('studio safeRouteError — cross-bundle identity mapping', () => {
  it('maps a foreign StudioApplicationError AUTH_REQUIRED identity to 401', async () => {
    const response = safeRouteError(new ForeignStudioApplicationError('AUTH_REQUIRED'));
    expect(response.status).toBe(401);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'AUTH_REQUIRED',
    });
  });

  it('maps a foreign StudioApplicationError VALIDATION_FAILED identity to 422', async () => {
    const response = safeRouteError(new ForeignStudioApplicationError('VALIDATION_FAILED'));
    expect(response.status).toBe(422);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'VALIDATION_FAILED',
    });
  });

  it('maps a foreign StudioRepositoryError identity to 503 PERSISTENCE_UNAVAILABLE', async () => {
    const response = safeRouteError(new ForeignStudioRepositoryError());
    expect(response.status).toBe(503);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'PERSISTENCE_UNAVAILABLE',
    });
  });

  it('maps a foreign ZodError identity to 400 VALIDATION_FAILED', async () => {
    const response = safeRouteError(new ForeignZodError());
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'VALIDATION_FAILED',
    });
  });

  it('maps a legitimate local ZodError to 400 VALIDATION_FAILED', async () => {
    const response = safeRouteError(
      new ZodError([{ code: 'custom', message: 'local validation issue', path: [] }]),
    );
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'VALIDATION_FAILED',
    });
  });

  it('keeps unknown errors at 500 INTERNAL_ERROR instead of a misleading known error', async () => {
    const response = safeRouteError(new Error('boom'));
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'INTERNAL_ERROR',
    });
  });

  it('keeps a plain object with only { name: "StudioApplicationError" } at 500 INTERNAL_ERROR', async () => {
    const response = safeRouteError({ name: 'StudioApplicationError' });
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'INTERNAL_ERROR',
    });
  });

  it('keeps the same name with an INVALID code at 500 INTERNAL_ERROR', async () => {
    const response = safeRouteError(new ForeignStudioApplicationError('BOGUS_CODE'));
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'INTERNAL_ERROR',
    });
  });

  it('keeps a fake name-only ZodError at 500 INTERNAL_ERROR (no issues array)', async () => {
    const fake = new Error('fake zod');
    fake.name = 'ZodError';
    const response = safeRouteError(fake);
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'INTERNAL_ERROR',
    });
  });

  it('keeps a plain object with only { name: "ZodError" } at 500 INTERNAL_ERROR', async () => {
    const response = safeRouteError({ name: 'ZodError' });
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'INTERNAL_ERROR',
    });
  });

  it('rejects malformed or empty foreign Zod issue arrays', async () => {
    const malformed = [
      new ForeignZodError([]),
      new ForeignZodError([{ message: 'missing code and path' }]),
      new ForeignZodError([{ code: 'custom', message: 'bad path', path: [true] }]),
    ];

    for (const error of malformed) {
      const response = safeRouteError(error);
      expect(response.status).toBe(500);
      await expect(response.json()).resolves.toMatchObject({
        ok: false,
        code: 'INTERNAL_ERROR',
      });
    }
  });

  it('rejects a plain object even when it copies a credible-looking Zod issue', async () => {
    const response = safeRouteError({
      name: 'ZodError',
      message: 'copied fields',
      issues: [{ code: 'custom', message: 'copied issue', path: [] }],
    });
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'INTERNAL_ERROR',
    });
  });

  it('keeps a foreign StudioRepositoryError with an INVALID code at 500 INTERNAL_ERROR', async () => {
    const response = safeRouteError(new ForeignStudioRepositoryError('BOGUS_CODE'));
    expect(response.status).toBe(500);
    await expect(response.json()).resolves.toMatchObject({
      ok: false,
      code: 'INTERNAL_ERROR',
    });
  });
});
