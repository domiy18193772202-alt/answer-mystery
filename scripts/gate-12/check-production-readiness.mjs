// Gate 12 owns the current production-readiness command. The underlying audit
// remains shared with the historical Gate 10 entrypoint to keep one source of truth.
await import('../gate-10/check-production-readiness.mjs');
