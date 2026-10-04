import { createHash } from 'node:crypto';
import { StudioAuthService } from '../../packages/application/src/studio-auth-service';
import { StudioAdminGovernanceService } from '../../packages/application/src/studio-admin-governance-service';
import {
  emptyStudioSnapshot,
  sanitizeAuditText,
  sanitizeAuditValue,
  STUDIO_ROLES,
  type AuditLogRecord,
  type StudioAdminUser,
  type StudioPersistence,
  type StudioRole,
} from '../../packages/domain/src/studio-authoring';

/** Isolated repository double: no environment URLs or network/database calls. */
export function rbacHarness() {
  const admins = new Map<string, StudioAdminUser>(
    STUDIO_ROLES.map((role) => [
      role,
      {
        id: role,
        displayName: role,
        role,
        status: 'active',
        createdAt: '2026-10-02T00:00:00Z',
        updatedAt: '2026-10-02T00:00:00Z',
      },
    ]),
  );
  const audit: AuditLogRecord[] = [];
  let failAudit = false;
  const tx = {
    findAdminById: async (id: string) => admins.get(id),
    listAdmins: async () => [...admins.values()],
    createAdmin: async (value: StudioAdminUser) => {
      admins.set(value.id, value);
      return value;
    },
    updateAdmin: async (value: StudioAdminUser) => {
      admins.set(value.id, value);
      return value;
    },
    lockAdminGovernance: async () => {},
    hasCompletedOwnerBootstrap: async () =>
      audit.some(
        (row) =>
          row.action === 'ADMIN_BOOTSTRAP' &&
          (row.after as { result?: string } | null)?.result === 'SUCCEEDED',
      ),
    appendAudit: async (value: AuditLogRecord) => {
      if (failAudit) throw new Error('audit failure');
      const next = {
        ...value,
        before: sanitizeAuditValue(value.before),
        after: sanitizeAuditValue(value.after),
        reason: sanitizeAuditText(value.reason),
      };
      audit.push(next);
      return next;
    },
    listAudit: async () => audit,
    readSnapshot: async () => emptyStudioSnapshot(),
    upsertDevelopmentAdmin: async (value: StudioAdminUser) =>
      admins.get(value.id) ?? (admins.set(value.id, value), value),
    createAdminSession: async () => {},
    findAdminSessionByTokenHash: async (hash: string) => {
      const role = STUDIO_ROLES.find(
        (role) => createHash('sha256').update(role).digest('hex') === hash,
      );
      return role
        ? { id: role, adminUserId: role, revokedAt: null, expiresAt: '2099-01-01T00:00:00Z' }
        : undefined;
    },
  };
  const persistence = {
    ...tx,
    provider: 'postgres',
    unitOfWork: {
      run: async (work: (repositories: typeof tx) => Promise<unknown>) => {
        const before = new Map(admins);
        const count = audit.length;
        try {
          return await work(tx);
        } catch (error) {
          admins.clear();
          for (const [id, value] of before) admins.set(id, value);
          audit.splice(count);
          throw error;
        }
      },
    },
  } as unknown as StudioPersistence;
  const auth = new StudioAuthService({ persistence, environment: 'test', mockAdminEnabled: true });
  const governance = new StudioAdminGovernanceService(persistence);
  return {
    admins,
    audit,
    persistence,
    auth,
    governance,
    setAuditFailure: (value: boolean) => {
      failAudit = value;
    },
    actor: (role: StudioRole) => auth.authenticate(role),
  };
}
