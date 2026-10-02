import {
  hasPermission,
  type AdminPermission,
  type StudioActor,
  type StudioRepositories,
} from '@answer-mystery/domain/studio-authoring';
import { StudioApplicationError } from './studio-errors';

/** Recheck the persisted identity inside the transaction before any mutation. */
export async function authorizeStudio(
  repositories: StudioRepositories,
  actor: StudioActor,
  permission: AdminPermission,
) {
  const current = await repositories.findAdminById(actor.id);
  if (
    !current ||
    current.status !== 'active' ||
    current.role !== actor.role ||
    !hasPermission(current, permission.resource, permission.action, permission.scope)
  )
    throw new StudioApplicationError('PERMISSION_DENIED', '无权限执行此操作。');
}
