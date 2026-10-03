import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  type StudioActor,
  type StudioPermission,
  type StudioPersistence,
} from '@answer-mystery/domain/studio-authoring';
import { StudioApplicationError } from './studio-errors';
import { verifyStudioIdentity, type StudioIdentityTrust } from './studio-identity';
import {
  legacyPermissions,
  ADMIN_ROLES,
  hasPermission,
  LEGACY_PERMISSION_TARGETS,
  type AdminResource,
  type AdminAction,
  type AdminScope,
} from '@answer-mystery/domain/studio-authoring';

function tokenHash(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export interface StudioAuthDependencies {
  readonly persistence: StudioPersistence;
  readonly environment: 'development' | 'test' | 'production';
  readonly mockAdminEnabled: boolean;
  readonly identity?: StudioIdentityTrust | null;
  readonly productionAdmission?: () => Promise<void>;
  readonly now?: () => Date;
}

export class StudioAuthService {
  private readonly now: () => Date;

  constructor(private readonly dependencies: StudioAuthDependencies) {
    this.now = dependencies.now ?? (() => new Date());
  }

  async createDevelopmentSession(developmentAdminId = 'studio-development-owner'): Promise<{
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
    const actor = await this.dependencies.persistence.unitOfWork.run(async (tx) => {
      await tx.lockAdminGovernance();
      if (
        developmentAdminId !== 'studio-development-owner' &&
        !/^studio-preview-(owner|admin|editor|finance|analyst|support-(a|b|lead))$/.test(
          developmentAdminId,
        )
      )
        throw new StudioApplicationError('AUTH_REQUIRED', '本地审阅身份不正确。');
      const existing = await tx.findAdminById(developmentAdminId);
      if (existing) return existing;
      if (developmentAdminId !== 'studio-development-owner')
        throw new StudioApplicationError('AUTH_REQUIRED', '请先准备隔离审阅身份。');
      const admin = await tx.upsertDevelopmentAdmin({
        id: 'studio-development-owner',
        displayName: 'Studio 开发管理员',
        role: 'owner',
        status: 'active',
        createdAt: now.toISOString(),
        updatedAt: now.toISOString(),
      });
      await tx.appendAudit({
        id: randomUUID(),
        actorId: admin.id,
        roleSnapshot: admin.role,
        requestId: randomUUID(),
        action: 'CREATE_ADMIN',
        entityType: 'ADMIN',
        entityId: admin.id,
        before: null,
        after: admin,
        reason: '开发环境首次初始化 Owner 管理员身份。',
        createdAt: now.toISOString(),
      });
      return admin;
    });
    if (actor.status !== 'active')
      throw new StudioApplicationError('AUTH_REQUIRED', 'Studio 管理员已停用。');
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
        permissions: legacyPermissions(actor.role),
      },
    };
  }

  async authenticate(token: string | undefined): Promise<StudioActor> {
    if (this.dependencies.environment === 'production') {
      if (!this.dependencies.identity || !this.dependencies.productionAdmission)
        throw new StudioApplicationError('AUTH_REQUIRED', '管理员生产入口未配置。');
      await this.dependencies.productionAdmission();
    }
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
    if (
      !admin ||
      admin.status !== 'active' ||
      !Object.hasOwn(ADMIN_ROLES, admin.role) ||
      (this.dependencies.environment === 'production' && admin.id.startsWith('studio-development'))
    ) {
      throw new StudioApplicationError('AUTH_REQUIRED', 'Studio 管理员不可用。');
    }
    return {
      requestId: randomUUID(),
      id: admin.id,
      displayName: admin.displayName,
      role: admin.role,
      permissions: legacyPermissions(admin.role),
    };
  }

  async createIdentitySession(assertion: string, nonce: string) {
    const trust = this.dependencies.identity;
    if (!trust) throw new StudioApplicationError('AUTH_REQUIRED', '管理员身份入口未配置。');
    if (this.dependencies.environment === 'production') {
      if (!this.dependencies.productionAdmission)
        throw new StudioApplicationError('AUTH_REQUIRED', '生产准入检查未配置。');
      await this.dependencies.productionAdmission();
    }
    const now = this.now();
    const claims = verifyStudioIdentity(assertion, nonce, trust, now);
    const requestId = randomUUID();
    const token = randomBytes(32).toString('base64url');
    const actor = await this.dependencies.persistence.unitOfWork.run(async (tx) => {
      await tx.lockAdminGovernance();
      const replayHash = tokenHash(`studio-identity:${claims.iss}:${claims.jti}`);
      if (await tx.findAdminSessionByTokenHash(replayHash))
        throw new StudioApplicationError('AUTH_REQUIRED', '登录凭证已使用，请重新登录。');
      let admin = await tx.findAdminById(claims.sub);
      if (!admin && claims.sub === trust.bootstrapSubject && (await tx.listAdmins()).length === 0) {
        admin = await tx.createAdmin({
          id: claims.sub,
          displayName: '首位后台负责人',
          role: 'owner',
          status: 'active',
          createdAt: now.toISOString(),
          updatedAt: now.toISOString(),
        });
        await tx.appendAudit({
          id: randomUUID(),
          actorId: admin.id,
          roleSnapshot: admin.role,
          requestId,
          action: 'CREATE_ADMIN',
          entityType: 'ADMIN',
          entityId: admin.id,
          before: null,
          after: admin,
          reason: '受信身份首次初始化后台负责人。',
          createdAt: now.toISOString(),
        });
      }
      if (!admin || admin.status !== 'active' || !Object.hasOwn(ADMIN_ROLES, admin.role))
        throw new StudioApplicationError('AUTH_REQUIRED', '此身份尚未获准访问后台，请联系负责人。');
      await tx.createAdminSession({
        id: randomUUID(),
        adminUserId: admin.id,
        tokenHash: replayHash,
        createdAt: now.toISOString(),
        expiresAt: new Date(claims.exp * 1000).toISOString(),
        revokedAt: now.toISOString(),
      });
      await tx.createAdminSession({
        id: randomUUID(),
        adminUserId: admin.id,
        tokenHash: tokenHash(token),
        createdAt: now.toISOString(),
        expiresAt: new Date(now.getTime() + 8 * 3600_000).toISOString(),
        revokedAt: null,
      });
      await tx.appendAudit({
        id: randomUUID(),
        actorId: admin.id,
        roleSnapshot: admin.role,
        requestId,
        action: 'ADMIN_LOGIN',
        entityType: 'ADMIN',
        entityId: admin.id,
        before: null,
        after: { identityVerified: true },
        reason: '管理员通过受信身份登录后台。',
        createdAt: now.toISOString(),
      });
      return {
        id: admin.id,
        displayName: admin.displayName,
        role: admin.role,
        requestId,
        permissions: legacyPermissions(admin.role),
      };
    });
    return { token, actor };
  }

  async revokeSession(token: string | undefined) {
    const actor = await this.authenticate(token);
    await this.dependencies.persistence.unitOfWork.run(async (tx) => {
      await tx.lockAdminGovernance();
      const session = await tx.findAdminSessionByTokenHash(tokenHash(token!));
      if (!session) throw new StudioApplicationError('AUTH_REQUIRED', '会话不可用。');
      await tx.revokeAdminSession(session.id, this.now().toISOString());
      await tx.appendAudit({
        id: randomUUID(),
        actorId: actor.id,
        roleSnapshot: actor.role,
        requestId: actor.requestId ?? randomUUID(),
        action: 'ADMIN_LOGOUT',
        entityType: 'ADMIN',
        entityId: actor.id,
        before: null,
        after: { sessionRevoked: true },
        reason: '管理员退出后台并撤销当前会话。',
        createdAt: this.now().toISOString(),
      });
    });
  }

  require(actor: StudioActor, permission: StudioPermission): void {
    const target = LEGACY_PERMISSION_TARGETS[permission];
    this.requirePermission(actor, target.resource, target.action, target.scope);
  }

  requirePermission(
    actor: StudioActor,
    resource: AdminResource,
    action: AdminAction,
    scope: AdminScope = 'ALL',
  ): void {
    if (!hasPermission(actor, resource, action, scope)) {
      throw new StudioApplicationError('PERMISSION_DENIED', '当前管理员没有执行这项操作的权限。');
    }
  }
}
