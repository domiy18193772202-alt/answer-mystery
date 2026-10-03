import type {
  StudioActor,
  StudioPermission,
  StudioRole,
  StudioAuthoringSnapshot,
} from './contracts';

export const ADMIN_RESOURCES = [
  'WORLD',
  'TEST',
  'QUESTION',
  'CHARACTER',
  'MODEL',
  'PUBLICATION',
  'USER',
  'MEMBER',
  'PRODUCT',
  'ORDER',
  'GROWTH',
  'REWARD',
  'WITHDRAWAL',
  'CREATOR_SUBMISSION',
  'ADMIN',
  'ROLE',
  'AUDIT_LOG',
  'SYSTEM_SETTING',
  'SUPPORT',
  'SUPPORT_QUEUE',
  'REFUND',
  'RECONCILIATION',
  'PAYMENT_CHANNEL',
] as const;
export const ADMIN_ACTIONS = [
  'READ',
  'CREATE',
  'UPDATE',
  'DELETE',
  'ARCHIVE',
  'PUBLISH',
  'OFFLINE',
  'ROLLBACK',
  'ASSIGN',
  'DISABLE',
  'APPROVE',
  'EXECUTE',
] as const;
export type AdminResource = (typeof ADMIN_RESOURCES)[number];
export type AdminAction = (typeof ADMIN_ACTIONS)[number];
export type AdminScope = 'ALL' | 'SUPPORT';
export interface AdminPermission {
  readonly resource: AdminResource;
  readonly action: AdminAction;
  readonly scope: AdminScope;
}
export interface AdminRole {
  readonly id: StudioRole;
  readonly name: string;
  readonly permissions: readonly AdminPermission[];
}
const content: readonly AdminResource[] = ['WORLD', 'TEST', 'QUESTION', 'CHARACTER', 'MODEL'];
function grants(
  resources: readonly AdminResource[],
  actions: readonly AdminAction[],
  scope: AdminScope = 'ALL',
): AdminPermission[] {
  return resources.flatMap((resource) => actions.map((action) => ({ resource, action, scope })));
}
export const ADMIN_ROLES: Readonly<Record<StudioRole, AdminRole>> = {
  owner: { id: 'owner', name: 'Owner', permissions: grants(ADMIN_RESOURCES, ADMIN_ACTIONS) },
  admin: {
    id: 'admin',
    name: 'Admin',
    permissions: [
      ...grants(content, ['READ', 'CREATE', 'UPDATE', 'DELETE', 'ARCHIVE']),
      ...grants(['PUBLICATION'], ['READ', 'PUBLISH', 'OFFLINE', 'ROLLBACK']),
      ...grants(['USER', 'PRODUCT', 'ORDER', 'GROWTH'], ['READ', 'CREATE', 'UPDATE']),
      ...grants(['AUDIT_LOG'], ['READ']),
      ...grants(['MEMBER'], ['READ', 'CREATE', 'UPDATE']),
      ...grants(['SUPPORT'], ['READ', 'CREATE', 'UPDATE'], 'SUPPORT'),
      ...grants(['SUPPORT_QUEUE'], ['READ', 'ASSIGN'], 'SUPPORT'),
      ...grants(['REFUND'], ['READ', 'CREATE']),
      ...grants(['RECONCILIATION', 'PAYMENT_CHANNEL'], ['READ']),
    ],
  },
  editor: {
    id: 'editor',
    name: 'Editor',
    permissions: [
      ...grants(content, ['READ', 'CREATE', 'UPDATE', 'DELETE', 'ARCHIVE']),
      ...grants(['PUBLICATION'], ['READ']),
    ],
  },
  finance: {
    id: 'finance',
    name: 'Finance',
    permissions: [
      ...grants(['PRODUCT', 'ORDER', 'GROWTH'], ['READ', 'CREATE', 'UPDATE']),
      ...grants(['REFUND'], ['READ', 'CREATE', 'UPDATE', 'EXECUTE']),
      ...grants(['RECONCILIATION'], ['READ', 'CREATE']),
      ...grants(['PAYMENT_CHANNEL', 'MEMBER'], ['READ']),
    ],
  },
  analyst: {
    id: 'analyst',
    name: 'Analyst',
    permissions: grants(
      [
        ...content,
        'PUBLICATION',
        'PRODUCT',
        'ORDER',
        'GROWTH',
        'MEMBER',
        'REFUND',
        'RECONCILIATION',
        'PAYMENT_CHANNEL',
      ],
      ['READ'],
    ),
  },
  support: {
    id: 'support',
    name: 'Support',
    permissions: [
      ...grants(['USER'], ['READ'], 'SUPPORT'),
      ...grants(['SUPPORT'], ['READ', 'CREATE', 'UPDATE'], 'SUPPORT'),
    ],
  },
  support_lead: {
    id: 'support_lead',
    name: 'Support Lead',
    permissions: [
      ...grants(['USER'], ['READ'], 'SUPPORT'),
      ...grants(['SUPPORT'], ['READ', 'CREATE', 'UPDATE'], 'SUPPORT'),
      ...grants(['SUPPORT_QUEUE'], ['READ', 'ASSIGN'], 'SUPPORT'),
    ],
  },
};

/** The authenticated role is resolved from persistence, never from client input. */
export function hasPermission(
  actor: Pick<StudioActor, 'role'>,
  resource: AdminResource,
  action: AdminAction,
  scope: AdminScope = 'ALL',
): boolean {
  if (scope !== 'ALL' && scope !== 'SUPPORT') return false;
  return (
    ADMIN_ROLES[actor.role]?.permissions.some(
      (permission) =>
        permission.resource === resource &&
        permission.action === action &&
        (permission.scope === 'ALL' || permission.scope === scope),
    ) ?? false
  );
}

export const LEGACY_PERMISSION_TARGETS: Readonly<Record<StudioPermission, AdminPermission>> = {
  VIEW_CONTENT: { resource: 'TEST', action: 'READ', scope: 'ALL' },
  EDIT_CONTENT: { resource: 'TEST', action: 'UPDATE', scope: 'ALL' },
  PUBLISH_CONTENT: { resource: 'PUBLICATION', action: 'PUBLISH', scope: 'ALL' },
  VIEW_USERS: { resource: 'USER', action: 'READ', scope: 'SUPPORT' },
  VIEW_USER_LIFECYCLE: { resource: 'USER', action: 'READ', scope: 'SUPPORT' },
  VIEW_AUDIT: { resource: 'AUDIT_LOG', action: 'READ', scope: 'ALL' },
};
export function legacyPermissions(role: StudioRole): StudioPermission[] {
  return (Object.keys(LEGACY_PERMISSION_TARGETS) as StudioPermission[]).filter((key) => {
    const permission = LEGACY_PERMISSION_TARGETS[key];
    return hasPermission({ role }, permission.resource, permission.action, permission.scope);
  });
}

export function commandPermission(action: string): AdminPermission {
  const resource: AdminResource = action.includes('Character')
    ? 'CHARACTER'
    : action.includes('World')
      ? 'WORLD'
      : /Option|Question/.test(action)
        ? 'QUESTION'
        : /Dimension|Weight|Vector|simulate/.test(action)
          ? 'MODEL'
          : /publishTest|offlineTest/.test(action)
            ? 'PUBLICATION'
            : 'TEST';
  const operation: AdminAction =
    action === 'publishTest'
      ? 'PUBLISH'
      : action === 'offlineTest'
        ? 'OFFLINE'
        : /^(simulate|validate|dryRun|export)/.test(action)
          ? 'READ'
          : action.startsWith('delete')
            ? 'DELETE'
            : /^(create|duplicate)/.test(action)
              ? 'CREATE'
              : 'UPDATE';
  return { resource, action: operation, scope: 'ALL' };
}

export function routePermission(path: string): AdminPermission | undefined {
  if (path === '/' || path === '/login' || path === '/search') return undefined;
  const business = path.split('/')[1];
  const businessResource: Partial<Record<string, AdminResource>> = {
    orders: 'ORDER',
    payments: 'ORDER',
    members: 'PRODUCT',
    marketing: 'GROWTH',
    support: 'USER',
    finance: 'ORDER',
  };
  if (businessResource[business])
    return {
      resource: businessResource[business]!,
      action: 'READ',
      scope: business === 'support' ? 'SUPPORT' : 'ALL',
    };
  const resource: AdminResource = path.startsWith('/system/admins')
    ? 'ADMIN'
    : path.startsWith('/system/roles')
      ? 'ROLE'
      : path === '/audit' || path === '/system/audit'
        ? 'AUDIT_LOG'
        : path.startsWith('/users')
          ? 'USER'
          : path === '/commerce'
            ? 'PRODUCT'
            : ['/growth', '/analytics', '/data', '/profiles'].includes(path)
              ? 'GROWTH'
              : ['/validation', '/publications'].includes(path)
                ? 'PUBLICATION'
                : path === '/system'
                  ? 'SYSTEM_SETTING'
                  : path.startsWith('/worlds')
                    ? 'WORLD'
                    : path.startsWith('/characters')
                      ? 'CHARACTER'
                      : path === '/questions'
                        ? 'QUESTION'
                        : ['/dimensions', '/matrix', '/simulator'].includes(path)
                          ? 'MODEL'
                          : 'TEST';
  return {
    resource,
    action: 'READ',
    scope: resource === 'USER' ? 'SUPPORT' : 'ALL',
  };
}

/** Capabilities use formal persisted roles and the same centralized permission matrix. */
export function operationsCapabilities(actor: StudioActor) {
  return {
    support: hasPermission(actor, 'SUPPORT', 'UPDATE', 'SUPPORT'),
    lead: hasPermission(actor, 'SUPPORT_QUEUE', 'ASSIGN', 'SUPPORT'),
    membershipWrite:
      hasPermission(actor, 'MEMBER', 'UPDATE') && hasPermission(actor, 'USER', 'READ', 'ALL'),
    transactionWrite: hasPermission(actor, 'REFUND', 'CREATE'),
    refundApprove: hasPermission(actor, 'REFUND', 'APPROVE'),
    refundExecute: hasPermission(actor, 'REFUND', 'EXECUTE'),
    contentSubmit: hasPermission(actor, 'TEST', 'UPDATE'),
  };
}

/** Compatibility for prior evidence tooling; no file storage or ID based grants. */
export const localPreviewCapabilities = operationsCapabilities;

export function emptyStudioSnapshot(): StudioAuthoringSnapshot {
  return {
    worlds: [],
    tests: [],
    questions: [],
    options: [],
    globalDimensions: [],
    localDimensions: [],
    optionWeights: [],
    testDimensionWeights: [],
    characters: [],
    testCharacters: [],
    characterVectors: [],
    localCharacterVectors: [],
    resultTemplates: [],
    commercialConfigs: [],
    assets: [],
    canonicalImports: [],
    contentPackImports: [],
    testVersions: [],
    modelVersions: [],
    resultTemplateVersions: [],
    publications: [],
    currentPublications: [],
  };
}
