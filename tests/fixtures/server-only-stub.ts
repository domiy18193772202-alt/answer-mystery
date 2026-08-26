// Test-only stub for the `server-only` package.
//
// `server-only` throws when imported outside a React Server Component bundler
// context. Unit tests that exercise Studio server logic (e.g. safeRouteError)
// must be able to import those modules, so this no-op module is aliased in
// vitest.config.ts.
export {};
