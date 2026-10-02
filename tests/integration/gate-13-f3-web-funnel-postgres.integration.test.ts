import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { PublishedContentService, createGrowthServices } from '../../packages/application/src';
import { createGuestSessionService } from '../../packages/application/src';
import { createOpaqueTokenCodec } from '../../packages/auth/src';
import { CLIENT_ANALYTICS_EVENTS } from '../../packages/domain/src/growth';
import { openGate6Database, GATE6_ROOT_DATABASE_URL } from '../fixtures/gate-6-postgres';

const suite = GATE6_ROOT_DATABASE_URL ? describe : describe.skip;

suite.sequential('Gate 13 F3 durable Web funnel analytics', () => {
  it('accepts the full client dictionary and deduplicates every request', async () => {
    const db = await openGate6Database();
    try {
      const sessions = createGuestSessionService({
        unitOfWork: db.cloud.unitOfWork,
        tokenCodec: createOpaqueTokenCodec({
          keys: [{ version: 'f3', secret: 'gate13-f3-analytics-test-secret-at-least-32-bytes' }],
          activeKeyVersion: 'f3',
        }),
        now: () => new Date().toISOString(),
        nextId: (kind) => `${kind}-${randomUUID()}`,
        anonymousIdentityExpiresAt: (at) => new Date(Date.parse(at) + 86_400_000).toISOString(),
        credentialExpiresAt: (at) => new Date(Date.parse(at) + 86_400_000).toISOString(),
      });
      const guest = await sessions.issue();
      const owner = { kind: 'anonymous' as const, id: guest.anonymousIdentity.id };
      const growth = createGrowthServices({
        unitOfWork: db.growth.unitOfWork,
        published: new PublishedContentService(db.studio),
        environment: 'test',
        paymentSecret: Buffer.from('gate13-f3-payment-disabled-test-secret-at-least-32-bytes'),
      });

      for (const [index, name] of CLIENT_ANALYTICS_EVENTS.entries()) {
        const requestId = `gate13-f3-client-event-${index.toString().padStart(3, '0')}`;
        await growth.lifecycle.view(owner, { name, requestId });
        await growth.lifecycle.view(owner, { name, requestId });
      }

      const rows = await db.sql<{ name: string; count: number }[]>`
        select name, count(*)::int as count
        from analytics_events
        where anonymous_id = ${owner.id}
        group by name
        order by name
      `;
      expect(rows).toHaveLength(CLIENT_ANALYTICS_EVENTS.length);
      expect(rows.every((row) => row.count === 1)).toBe(true);
      expect(rows.map((row) => row.name).sort()).toEqual([...CLIENT_ANALYTICS_EVENTS].sort());
    } finally {
      await db.close();
    }
  }, 120_000);
});
