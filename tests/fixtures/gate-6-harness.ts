import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createMockAuthAdapter, createOpaqueTokenCodec } from '../../packages/auth/src';
import {
  ContentPackService,
  PublishedContentService,
  StudioAuthService,
  StudioPublicationService,
  ThreeKingdomsCanonicalImporter,
  createAnonymousAttemptService,
  createGuestSessionService,
  createGrowthServices,
  createIdentityClaimService,
} from '../../packages/application/src';
import type { CloudIdentityUnitOfWork } from '../../packages/domain/src/cloud-identity';
import type { GrowthOwner, GrowthUnitOfWork } from '../../packages/domain/src/growth';
import type { StudioPersistence } from '../../packages/domain/src/studio-authoring';
import { contentPackSchema } from '../../packages/schemas/src';

export const GATE6_TEST_SECRET = 'gate6-local-integration-only-at-least-32-bytes';
export async function publishGate6Worlds(persistence: StudioPersistence) {
  const auth = new StudioAuthService({ persistence, environment: 'test', mockAdminEnabled: true });
  const actor = (await auth.createDevelopmentSession()).actor;
  await new ThreeKingdomsCanonicalImporter({ persistence }).import(actor);
  const packs = new ContentPackService({ persistence });
  for (const file of ['shanhai', 'journey-west', 'jianghu', 'afterlight', 'greek-myth']) {
    const pack = contentPackSchema.parse(
      JSON.parse(readFileSync(resolve(`content-packs/gate-5/${file}.content-pack.json`), 'utf8')),
    );
    const dryRun = await packs.dryRun(pack);
    if (!['ready', 'already_imported'].includes(dryRun.outcome))
      throw new Error('Existing Content Pack conflict');
    await packs.import(actor, pack);
  }
  const publication = new StudioPublicationService({ persistence });
  const published = new PublishedContentService(persistence);
  const snapshot = await persistence.readSnapshot();
  for (const test of snapshot.tests) {
    if ((await publication.validate(test.id)).blockers.length)
      throw new Error('Invalid existing content');
    if (!(await published.find(test.slug)))
      await publication.publish(actor, {
        testId: test.id,
        expectedRevision: test.revision,
        idempotencyKey: `gate6-local-publication-${test.slug}`,
        notes: 'Existing content, dedicated Gate 6 local test database only.',
        status: 'published',
      });
  }
  return { actor, published };
}
export function gate6Harness(
  cloudUnitOfWork: CloudIdentityUnitOfWork,
  growthUnitOfWork: GrowthUnitOfWork,
  published: PublishedContentService,
) {
  let time = '2026-08-28T08:00:00.000Z';
  const now = () => time;
  const after = (instant: string, days: number) =>
    new Date(Date.parse(instant) + days * 86400000).toISOString();
  const codec = (version: string) =>
    createOpaqueTokenCodec({
      keys: [{ version, secret: GATE6_TEST_SECRET }],
      activeKeyVersion: version,
    });
  const ids = (kind: string) => `${kind}-${randomUUID()}`;
  const guestSessions = createGuestSessionService({
    unitOfWork: cloudUnitOfWork,
    tokenCodec: codec('v1'),
    now,
    anonymousIdentityExpiresAt: (at) => after(at, 30),
    credentialExpiresAt: (at) => after(at, 30),
    nextId: ids,
  });
  const mockAuth = createMockAuthAdapter({
    unitOfWork: cloudUnitOfWork,
    tokenCodec: codec('mock-auth-session-v1'),
    now,
    sessionExpiresAt: (at) => after(at, 30),
    nextId: ids,
    environment: 'test',
  });
  const attempts = createAnonymousAttemptService({
    unitOfWork: cloudUnitOfWork,
    publishedContent: published,
    now,
    anonymousIdentityExpiresAt: (at) => after(at, 30),
    nextId: ids,
  });
  const claims = createIdentityClaimService({
    unitOfWork: cloudUnitOfWork,
    guestSessions,
    now,
    nextId: ids,
  });
  const growth = createGrowthServices({
    unitOfWork: growthUnitOfWork,
    published,
    environment: 'test',
    paymentSecret: Buffer.from(GATE6_TEST_SECRET),
    now,
  });
  return {
    growth,
    guestSessions,
    mockAuth,
    attempts,
    claims,
    now,
    advance(milliseconds = 1000) {
      time = new Date(Date.parse(time) + milliseconds).toISOString();
    },
    setTime(value: string) {
      time = value;
    },
    async complete(owner: GrowthOwner, slug = 'three-kingdoms', offset = 0) {
      const principal =
        owner.kind === 'user'
          ? { kind: 'user' as const, userId: owner.id }
          : { kind: 'anonymous' as const, anonymousIdentityId: owner.id };
      const definition = await published.find(slug);
      if (!definition) throw new Error('Published fixture missing');
      const attempt = await attempts.startAttempt({ principal, testSlug: slug });
      await growth.lifecycle.recordAttempt(owner, attempt.id);
      for (const [index, question] of definition.testVersion.snapshot.questions.entries())
        await attempts.saveAnswer({
          principal,
          attemptId: attempt.id,
          questionId: question.id,
          optionId: question.options[(index + offset) % question.options.length]!.id,
        });
      const result = await attempts.completeAttempt({ principal, attemptId: attempt.id });
      await growth.lifecycle.recordAttempt(owner, attempt.id);
      return result;
    },
  };
}
export const LOCAL_REPORT_PRODUCT = {
  id: 'gate6-local-report-slot',
  type: 'REPORT_ACCESS' as const,
  title: '报告位置体验',
  description: '仅用于本地权益流程演练。不提供正式付费报告，不会扣款；正式报告内容尚未开放。',
  priceCents: 390,
  currency: 'CNY' as const,
  status: 'ACTIVE' as const,
  entitlements: [
    { type: 'REPORT_ACCESS' as const, resourceId: 'gate6-report-slot', durationDays: null },
  ],
  availability: 'PAID' as const,
  energyCost: 5,
  membershipIncluded: true,
  localTestOnly: true,
};
export const LOCAL_MEMBERSHIP_PRODUCT = {
  ...LOCAL_REPORT_PRODUCT,
  id: 'gate6-local-membership',
  type: 'MEMBERSHIP' as const,
  title: '会员权益体验',
  description: '本地 30 天会员权益演练，没有自动续费，不会真实扣款。',
  priceCents: 5900,
  energyCost: null,
  membershipIncluded: false,
  entitlements: [
    { type: 'MEMBERSHIP' as const, resourceId: 'answer-mystery-membership', durationDays: 30 },
  ],
};
