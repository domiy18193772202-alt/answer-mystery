import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  type StudioActor,
  type StudioPermission,
  type StudioPersistence,
  type StudioRole,
} from '@answer-mystery/domain/studio-authoring';
import { StudioApplicationError } from './studio-errors';

const ROLE_PERMISSIONS: Readonly<Record<StudioRole, readonly StudioPermission[]>> = {
  owner: [
    'VIEW_CONTENT',
    'EDIT_CONTENT',
    'PUBLISH_CONTENT',
    'VIEW_USERS',
    'VIEW_USER_LIFECYCLE',
    'VIEW_AUDIT',
  ],
  admin: [
    'VIEW_CONTENT',
    'EDIT_CONTENT',
    'PUBLISH_CONTENT',
    'VIEW_USERS',
    'VIEW_USER_LIFECYCLE',
    'VIEW_AUDIT',
  ],
  editor: ['VIEW_CONTENT', 'EDIT_CONTENT'],
  analyst: ['VIEW_CONTENT', 'VIEW_USERS'],
  finance: ['VIEW_CONTENT', 'VIEW_USERS'],
  support: ['VIEW_CONTENT', 'VIEW_USERS', 'VIEW_USER_LIFECYCLE'],
};

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface StudioAuthDependencies {
  readonly persistence: StudioPersistence;
  readonly environment: 'development' | 'test' | 'production';
  readonly mockAdminEnabled: boolean;
  readonly now?: () => Date;
}

export class StudioAuthService {
  private readonly now: () => Date;

  constructor(private readonly dependencies: StudioAuthDependencies) {
    this.now = dependencies.now ?? (() => new Date());
  }

  async createDevelopmentSession(): Promise<{
    readonly token: string;
    readonly actor: StudioActor;
  }> {
    if (this.dependencies.environment === 'production' || !this.dependencies.mockAdminEnabled) {
      throw new StudioApplicationError(
        'AUTH_REQUIRED',
        '生产环境未配置正式管理员身份提供方，Studio 已关闭。',
      );
    }
    const now = this.now();
    const actor = await this.dependencies.persistence.upsertDevelopmentAdmin({
      id: 'studio-development-owner',
      displayName: 'Studio 开发管理员',
      role: 'owner',
      status: 'active',
      createdAt: now.toISOString(),
      updatedAt: now.toISOString(),
    });
    const token = randomBytes(32).toString('base64url');
    await this.dependencies.persistence.createAdminSession({
      id: randomUUID(),
      adminUserId: actor.id,
      tokenHash: tokenHash(token),
      createdAt: now.toISOString(),
      expiresAt: new Date(now.getTime() + 8 * 60 * 60 * 1_000).toISOString(),
      revokedAt: null,
    });
    return {
      token,
      actor: {
        id: actor.id,
        displayName: actor.displayName,
        role: actor.role,
        permissions: ROLE_PERMISSIONS[actor.role],
      },
    };
  }

  async authenticate(token: string | undefined): Promise<StudioActor> {
    if (!token) throw new StudioApplicationError('AUTH_REQUIRED', '请先登录 Studio。');
    const session = await this.dependencies.persistence.findAdminSessionByTokenHash(
      tokenHash(token),
    );
    if (
      !session ||
      session.revokedAt ||
      new Date(session.expiresAt).getTime() <= this.now().getTime()
    ) {
      throw new StudioApplicationError('AUTH_REQUIRED', 'Studio 会话已过期，请重新登录。');
    }
    const admin = await this.dependencies.persistence.findAdminById(session.adminUserId);
    if (!admin || admin.status !== 'active') {
      throw new StudioApplicationError('AUTH_REQUIRED', 'Studio 管理员不可用。');
    }
    return {
      id: admin.id,
      displayName: admin.displayName,
      role: admin.role,
      permissions: ROLE_PERMISSIONS[admin.role],
    };
  }

  require(actor: StudioActor, permission: StudioPermission): void {
    if (!actor.permissions.includes(permission)) {
      throw new StudioApplicationError('PERMISSION_DENIED', '当前管理员没有执行这项操作的权限。');
    }
  }
}
