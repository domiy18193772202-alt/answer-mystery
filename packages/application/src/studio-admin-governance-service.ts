import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import {
  ADMIN_ROLES,
  STUDIO_ROLES,
  hasPermission,
  legacyPermissions,
  type StudioActor,
  type StudioAdminUser,
  type StudioPersistence,
} from '@answer-mystery/domain/studio-authoring';
import { StudioApplicationError } from './studio-errors';

const reason = z.string().trim().min(5, '请填写至少五个字的修改原因').max(500);
export const adminGovernanceCommandSchema = z.discriminatedUnion('action', [
  z
    .object({
      action: z.literal('create'),
      displayName: z.string().trim().min(1).max(80),
      role: z.enum(STUDIO_ROLES),
      reason,
    })
    .strict(),
  z
    .object({
      action: z.literal('assignRole'),
      adminId: z.string().min(1).max(100),
      role: z.enum(STUDIO_ROLES),
      reason,
    })
    .strict(),
  z.object({ action: z.literal('disable'), adminId: z.string().min(1).max(100), reason }).strict(),
]);

export class StudioAdminGovernanceService {
  constructor(private readonly persistence: StudioPersistence) {}
  async list(actor: StudioActor) {
    return this.persistence.unitOfWork.run(async (tx) => {
      const current = await tx.findAdminById(actor.id);
      if (
        !current ||
        current.status !== 'active' ||
        current.role !== actor.role ||
        !hasPermission(current, 'ADMIN', 'READ')
      )
        throw new StudioApplicationError('PERMISSION_DENIED', '无权限访问管理员管理。');
      return {
        admins: (await tx.listAdmins()).map((admin) => ({
          ...admin,
          permissions: ADMIN_ROLES[admin.role].permissions,
        })),
        roles: Object.values(ADMIN_ROLES),
      };
    });
  }
  async execute(actor: StudioActor, input: unknown) {
    const command = adminGovernanceCommandSchema.parse(input);
    return this.persistence.unitOfWork.run(async (tx) => {
      await tx.lockAdminGovernance();
      const current = await tx.findAdminById(actor.id);
      const action =
        command.action === 'create'
          ? 'CREATE'
          : command.action === 'disable'
            ? 'DISABLE'
            : 'ASSIGN';
      if (
        !current ||
        current.status !== 'active' ||
        current.role !== actor.role ||
        !hasPermission(current, 'ADMIN', action) ||
        (command.action === 'assignRole' && !hasPermission(current, 'ROLE', 'ASSIGN'))
      )
        throw new StudioApplicationError('PERMISSION_DENIED', '无权限修改管理员或角色。');
      const before = command.action === 'create' ? null : await tx.findAdminById(command.adminId);
      if (command.action !== 'create' && !before)
        throw new StudioApplicationError('NOT_FOUND', '管理员不存在。');
      if (
        before?.id === actor.id &&
        (command.action === 'disable' ||
          (command.action === 'assignRole' && command.role !== before.role))
      )
        throw new StudioApplicationError(
          'VALIDATION_FAILED',
          '不能停用或降低自己的权限，请由其他 Owner 操作。',
        );
      if (
        before?.role === 'owner' &&
        (await tx.listAdmins()).filter(
          (admin) => admin.role === 'owner' && admin.status === 'active',
        ).length <= 1 &&
        (command.action === 'disable' ||
          (command.action === 'assignRole' && command.role !== 'owner'))
      )
        throw new StudioApplicationError('VALIDATION_FAILED', '必须保留至少一位可用 Owner。');
      const now = new Date().toISOString();
      const next: StudioAdminUser =
        command.action === 'create'
          ? {
              id: randomUUID(),
              displayName: command.displayName,
              role: command.role,
              status: 'active',
              createdAt: now,
              updatedAt: now,
            }
          : {
              ...before!,
              ...(command.action === 'assignRole'
                ? { role: command.role }
                : { status: 'disabled' as const }),
              updatedAt: now,
            };
      const after =
        command.action === 'create' ? await tx.createAdmin(next) : await tx.updateAdmin(next);
      await tx.appendAudit({
        id: randomUUID(),
        actorId: actor.id,
        roleSnapshot: current.role,
        requestId: actor.requestId ?? randomUUID(),
        action:
          command.action === 'create'
            ? 'CREATE_ADMIN'
            : command.action === 'disable'
              ? 'DISABLE_ADMIN'
              : 'ASSIGN_ADMIN_ROLE',
        entityType: 'ADMIN',
        entityId: after.id,
        before,
        after,
        reason: command.reason,
        createdAt: now,
      });
      return { ...after, permissions: legacyPermissions(after.role) };
    });
  }
}
