export interface SchemaValidationIssue {
  readonly path: string;
  readonly message: string;
}

export class SchemaValidationError extends Error {
  readonly code = 'VALIDATION_FAILED';
  readonly issues: readonly SchemaValidationIssue[];

  constructor(path: string, message: string) {
    super(`${path}: ${message}`);
    this.name = 'SchemaValidationError';
    this.issues = [{ path, message }];
  }
}

export type SafeParseResult<T> =
  | { readonly success: true; readonly data: T }
  | { readonly success: false; readonly error: SchemaValidationError };

export interface RuntimeSchema<T> {
  parse(input: unknown): T;
  safeParse(input: unknown): SafeParseResult<T>;
}

export function defineRuntimeSchema<T>(parser: (input: unknown) => T): RuntimeSchema<T> {
  return {
    parse: parser,
    safeParse(input) {
      try {
        return { success: true, data: parser(input) };
      } catch (error) {
        if (error instanceof SchemaValidationError) {
          return { success: false, error };
        }
        throw error;
      }
    },
  };
}
