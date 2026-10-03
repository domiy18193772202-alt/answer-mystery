import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  allocateBusinessNumber,
  BUSINESS_NUMBER_MAX_ATTEMPTS,
} from '../packages/database/src/postgres/business-user-number';
import { studioV2CommandSchema } from '../packages/schemas/src/studio-operations';
import {
  operationsCapabilities,
  hasPermission,
  legacyPermissions,
  type StudioActor,
  type StudioRole,
} from '../packages/domain/src/studio-authoring';
import { supportUserSummaryDto } from '../packages/application/src/studio-user-directory-service';
import {
  sensitiveUserEntry,
  forbiddenSupportKeys,
  responseKeys,
} from './fixtures/gate14a-sensitive-user';

const actor = (role: StudioRole, id = 'arbitrary-persisted-id'): StudioActor => ({
  id,
  role,
  displayName: role,
  permissions: legacyPermissions(role),
});
const base = {
  action: 'saveTier',
  requestId: randomUUID(),
  expectedRevision: 0,
  confirmed: true,
  text: '有依据的规则更新',
  tier: {
    id: '',
    name: '正式会员',
    enabled: true,
    sortOrder: 1,
    revision: 0,
    priceCents: 7900,
    days: 30,
    rights: '客服权益',
    discountBps: 1000,
    pointsMultiplierBps: 15000,
    testAccessIds: ['test.one'],
    contentAccessIds: ['report.one'],
  },
};
describe('Gate14B formal backend contracts (replaces the removed file preview runtime)', () => {
  it('uses bounded collision retries and preserves an existing canonical number', async () => {
    let attempts = 0;
    let number: string | undefined;
    const result = await allocateBusinessNumber(
      {
        read: async () => number,
        tryInsert: async (n) => {
          attempts++;
          if (attempts < 3) return;
          number = n;
          return n;
        },
      },
      () => String(2345678900 + attempts),
    );
    expect(result).toBe('2345678902');
    expect(attempts).toBe(3);
    expect(
      await allocateBusinessNumber({
        read: async () => number,
        tryInsert: async () => {
          throw Error('must not reissue');
        },
      }),
    ).toBe(result);
  });
  it('fails after exactly the bounded limit and rejects an insecure candidate shape', async () => {
    let attempts = 0;
    await expect(
      allocateBusinessNumber(
        {
          read: async () => undefined,
          tryInsert: async () => {
            attempts++;
            return undefined;
          },
        },
        () => '2345678901',
      ),
    ).rejects.toThrow('BUSINESS_NUMBER_ALLOCATION_EXHAUSTED');
    expect(attempts).toBe(BUSINESS_NUMBER_MAX_ATTEMPTS);
    for (const candidate of ['123', '0123456789', 'phone:13800009021', '1e9'])
      await expect(
        allocateBusinessNumber(
          { read: async () => undefined, tryInsert: async () => undefined },
          () => candidate,
        ),
      ).rejects.toThrow('RANDOM_SOURCE_INVALID');
  });
  it('allocates secure numeric candidates and handles a simultaneous existing grant', async () => {
    const numbers = new Set<string>();
    for (let i = 0; i < 40; i++)
      numbers.add(
        await allocateBusinessNumber({ read: async () => undefined, tryInsert: async (n) => n }),
      );
    expect(numbers.size).toBe(40);
    for (const n of numbers) expect(n).toMatch(/^[1-9][0-9]{9}$/);
    let reads = 0;
    expect(
      await allocateBusinessNumber(
        {
          read: async () => (++reads === 1 ? undefined : '3456789012'),
          tryInsert: async () => undefined,
        },
        () => '3456789013',
      ),
    ).toBe('3456789012');
  });
  it('requires explicit confirmation, reason, request id and structured benefit bounds', () => {
    expect(studioV2CommandSchema.parse(base)).toEqual(base);
    for (const patch of [
      { confirmed: false },
      { text: '' },
      { requestId: 'untrusted' },
      { tier: { ...base.tier, discountBps: 10001 } },
      { tier: { ...base.tier, pointsMultiplierBps: 0 } },
      { tier: { ...base.tier, testAccessIds: ['a', 'a'] } },
    ])
      expect(studioV2CommandSchema.safeParse({ ...base, ...patch }).success).toBe(false);
  });
  it('rejects arbitrary JSON/secret metadata and all user-to-user messaging payloads', () => {
    for (const patch of [
      { credentials: { secret: 'must-deny' } },
      { benefits: { arbitrary: true } },
      { action: 'userToUserChat' },
      { action: 'friend' },
      { action: 'groupChat' },
    ])
      expect(studioV2CommandSchema.safeParse({ ...base, ...patch }).success).toBe(false);
    expect(
      studioV2CommandSchema.safeParse({
        action: 'setChannel',
        id: 'wechat_pay',
        requestId: randomUUID(),
        expectedRevision: 0,
        confirmed: true,
        text: '运营配置核对',
        channel: {
          status: 'DISABLED',
          configurationPresent: false,
          merchantLabel: '测试',
          secret: 'must-deny',
        },
      }).success,
    ).toBe(false);
  });
  it('uses centralized formal Support Lead grants regardless of a developer account ID', () => {
    expect(operationsCapabilities(actor('support_lead'))).toMatchObject({
      support: true,
      lead: true,
      membershipWrite: false,
      transactionWrite: false,
    });
    expect(operationsCapabilities(actor('support', 'studio-preview-support-lead'))).toMatchObject({
      support: true,
      lead: false,
    });
    expect(operationsCapabilities(actor('analyst', 'studio-preview-owner'))).toMatchObject({
      support: false,
      lead: false,
      membershipWrite: false,
      transactionWrite: false,
    });
    for (const role of ['support', 'support_lead'] as const) {
      expect(hasPermission(actor(role), 'USER', 'READ', 'SUPPORT')).toBe(true);
      expect(hasPermission(actor(role), 'USER', 'READ', 'ALL')).toBe(false);
      expect(hasPermission(actor(role), 'REFUND', 'EXECUTE')).toBe(false);
      expect(hasPermission(actor(role), 'AUDIT_LOG', 'READ')).toBe(false);
    }
  });
  it('separates Owner approval from Finance execution and keeps Analyst read-only', () => {
    expect(hasPermission(actor('owner'), 'REFUND', 'APPROVE')).toBe(true);
    expect(hasPermission(actor('finance'), 'REFUND', 'APPROVE')).toBe(false);
    expect(hasPermission(actor('finance'), 'REFUND', 'EXECUTE')).toBe(true);
    expect(operationsCapabilities(actor('admin')).membershipWrite).toBe(true);
    for (const resource of [
      'MEMBER',
      'REFUND',
      'RECONCILIATION',
      'SUPPORT',
      'PAYMENT_CHANNEL',
    ] as const)
      for (const action of ['CREATE', 'UPDATE', 'ASSIGN', 'APPROVE', 'EXECUTE'] as const)
        expect(hasPermission(actor('analyst'), resource, action)).toBe(false);
  });
  it('preserves the independent minimum-data whitelist with non-empty sensitive fixtures', () => {
    expect(sensitiveUserEntry.energyBalance).toBeGreaterThan(0);
    expect(sensitiveUserEntry.orderCount).toBeGreaterThan(0);
    const projected = supportUserSummaryDto(sensitiveUserEntry);
    expect(Object.keys(projected).sort()).toEqual(
      [
        'ownerKind',
        'ownerId',
        'lifecycleStatus',
        'accountStatus',
        'displayName',
        'loginName',
        'firstSeenAt',
        'registeredAt',
        'lastActiveAt',
      ].sort(),
    );
    for (const key of forbiddenSupportKeys) expect(responseKeys(projected)).not.toContain(key);
  });
});
