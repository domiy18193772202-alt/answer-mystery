export type StudioApplicationErrorCode =
  | 'AUTH_REQUIRED'
  | 'PERMISSION_DENIED'
  | 'EDIT_CONFLICT'
  | 'IDEMPOTENCY_CONFLICT'
  | 'NOT_FOUND'
  | 'VALIDATION_FAILED'
  | 'INVALID_ORIGIN'
  | 'PERSISTENCE_UNAVAILABLE';

export class StudioApplicationError extends Error {
  constructor(
    readonly code: StudioApplicationErrorCode,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'StudioApplicationError';
  }
}
