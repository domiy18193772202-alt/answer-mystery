import type { AnswerMysteryGlobalDimensionId } from '../three-kingdoms/contracts';
import type { WorldExperienceSpec, QuestionPresentationConfig } from '../world-experience';
import type { CharacterProfile, AssetSourceMetadata } from '../character-profile';

export const STUDIO_ROLES = [
  'owner',
  'admin',
  'editor',
  'analyst',
  'finance',
  'support',
  'support_lead',
] as const;

export const STUDIO_PERMISSIONS = [
  'VIEW_CONTENT',
  'EDIT_CONTENT',
  'PUBLISH_CONTENT',
  'VIEW_USERS',
  'VIEW_USER_LIFECYCLE',
  'VIEW_AUDIT',
] as const;

export const TEST_TYPES = ['mainline', 'side', 'social', 'stage'] as const;
export const TEST_STATUSES = ['draft', 'internal', 'published', 'offline'] as const;
export const QUESTION_TYPES = [
  'single-choice',
  'binary',
  'slider',
  'image-choice',
  'ranking',
  'allocation',
  'multi-select',
] as const;
export const SUPPORTED_QUESTION_TYPES = [
  'single-choice',
  'binary',
  'image-choice',
  'slider',
  'ranking',
  'allocation',
] as const;

export type StudioRole = (typeof STUDIO_ROLES)[number];
export type StudioPermission = (typeof STUDIO_PERMISSIONS)[number];
export type TestType = (typeof TEST_TYPES)[number];
export type TestStatus = (typeof TEST_STATUSES)[number];
export type QuestionType = (typeof QUESTION_TYPES)[number];
export type SupportedQuestionType = (typeof SUPPORTED_QUESTION_TYPES)[number];
export type StudioInstant = string;

export interface StudioActor {
  readonly id: string;
  readonly displayName: string;
  readonly role: StudioRole;
  readonly permissions: readonly StudioPermission[];
  readonly requestId?: string;
}

export interface StudioAdminUser {
  readonly id: string;
  readonly displayName: string;
  readonly role: StudioRole;
  readonly status: 'active' | 'disabled';
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
}

export interface StudioAdminSession {
  readonly id: string;
  readonly adminUserId: string;
  readonly tokenHash: string;
  readonly createdAt: StudioInstant;
  readonly expiresAt: StudioInstant;
  readonly revokedAt: StudioInstant | null;
}

export interface AssetMetadata {
  readonly sourceMetadata?: AssetSourceMetadata | null;
  readonly id: string;
  readonly stableKey: string;
  readonly kind: 'image' | 'video' | 'audio' | 'document';
  readonly url: string;
  readonly alt: string;
  readonly width: number | null;
  readonly height: number | null;
  readonly usage: string;
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
  readonly revision: number;
}

export interface WorldDraft {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly shortDescription: string;
  readonly longDescription: string;
  readonly status: 'draft' | 'active' | 'offline';
  readonly themeKey: string;
  readonly coverAsset: string | null;
  readonly heroAsset: string | null;
  readonly sortOrder: number;
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
  readonly revision: number;
}

export interface TestDraft {
  readonly experience?: WorldExperienceSpec | null;
  readonly id: string;
  readonly worldId: string;
  readonly slug: string;
  readonly name: string;
  readonly subtitle: string;
  readonly description: string;
  readonly testType: TestType;
  readonly status: TestStatus;
  readonly estimatedMinutes: number;
  readonly coverAsset: string | null;
  readonly heroAsset: string | null;
  readonly locale: string;
  readonly algorithmVersion: string;
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
  readonly revision: number;
}

export interface QuestionDraft {
  readonly presentation?: QuestionPresentationConfig | null;
  readonly id: string;
  readonly testId: string;
  readonly stableKey: string;
  readonly sortOrder: number;
  readonly type: QuestionType;
  readonly prompt: string;
  readonly context: string;
  readonly helperText: string;
  readonly required: boolean;
  readonly questionWeight: number;
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
  readonly revision: number;
}

export interface OptionDraft {
  readonly id: string;
  readonly questionId: string;
  readonly stableKey: string;
  readonly sortOrder: number;
  readonly label: string;
  readonly description: string;
  readonly asset: string | null;
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
  readonly revision: number;
}

export interface GlobalDimensionDefinition {
  readonly id: AnswerMysteryGlobalDimensionId;
  readonly label: string;
  readonly lowLabel: string;
  readonly highLabel: string;
  readonly sortOrder: number;
  readonly readOnly: true;
}

export interface LocalDimensionDraft {
  readonly id: string;
  readonly testId: string;
  readonly stableKey: string;
  readonly label: string;
  readonly lowLabel: string;
  readonly highLabel: string;
  readonly modelWeight: number;
  readonly sortOrder: number;
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
  readonly revision: number;
}

export interface OptionWeightDraft {
  readonly optionId: string;
  readonly dimensionId: string;
  readonly weight: number;
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
}

export interface TestDimensionWeightDraft {
  readonly testId: string;
  readonly dimensionId: string;
  readonly weight: number;
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
}

export interface CharacterDraft {
  readonly profile?: CharacterProfile | null;
  readonly id: string;
  readonly worldId: string;
  readonly stableKey: string;
  readonly name: string;
  readonly shortTitle: string;
  readonly summary: string;
  readonly keywords: readonly string[];
  readonly freeExplanation: string;
  readonly portraitAsset: string | null;
  readonly shareAsset: string | null;
  readonly status: 'draft' | 'active' | 'offline';
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
  readonly revision: number;
}

export interface TestCharacterDraft {
  readonly testId: string;
  readonly characterId: string;
  readonly sortOrder: number;
}

export interface CharacterVectorDraft {
  readonly characterId: string;
  readonly dimensionId: AnswerMysteryGlobalDimensionId;
  readonly value: number;
  readonly updatedAt: StudioInstant;
}

export interface LocalCharacterVectorDraft {
  readonly characterId: string;
  readonly testId: string;
  readonly dimensionId: string;
  readonly value: number;
  readonly updatedAt: StudioInstant;
}

export interface ResultTemplateDraft {
  readonly id: string;
  readonly characterId: string;
  readonly locale: string;
  readonly headline: string;
  readonly tagline: string;
  readonly keywords: readonly string[];
  readonly whyLines: readonly string[];
  readonly freeSummary: string;
  readonly deepReportPreview: string;
  readonly shareLine: string;
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
  readonly revision: number;
}

export interface CommercialDisplayConfigDraft {
  readonly testId: string;
  readonly freeResultEnabled: boolean;
  readonly deepReportEnabled: boolean;
  readonly displayPrice: number;
  readonly currency: 'CNY';
  readonly paywallTitle: string;
  readonly paywallDescription: string;
  readonly createdAt: StudioInstant;
  readonly updatedAt: StudioInstant;
  readonly revision: number;
}

export interface CanonicalImportRecord {
  readonly id: string;
  readonly importer: string;
  readonly sourceHash: string;
  readonly provenance: string;
  readonly worldId: string;
  readonly testId: string;
  readonly importedAt: StudioInstant;
  readonly importedBy: string;
}

export interface ContentPackImportRecord {
  readonly id: string;
  readonly packId: string;
  readonly packRevision: number;
  readonly contentHash: string;
  readonly worldId: string;
  readonly testId: string;
  readonly importedAt: StudioInstant;
  readonly importedBy: string;
}

export interface PublishedTestSnapshot {
  readonly schemaVersion: 1;
  readonly world: Pick<
    WorldDraft,
    | 'id'
    | 'slug'
    | 'name'
    | 'shortDescription'
    | 'longDescription'
    | 'themeKey'
    | 'coverAsset'
    | 'heroAsset'
  >;
  readonly test: Pick<
    TestDraft,
    | 'id'
    | 'worldId'
    | 'slug'
    | 'name'
    | 'subtitle'
    | 'description'
    | 'testType'
    | 'estimatedMinutes'
    | 'coverAsset'
    | 'heroAsset'
    | 'locale'
    | 'experience'
  >;
  readonly questions: readonly (Pick<
    QuestionDraft,
    | 'id'
    | 'stableKey'
    | 'sortOrder'
    | 'type'
    | 'prompt'
    | 'context'
    | 'helperText'
    | 'required'
    | 'questionWeight'
    | 'presentation'
  > & {
    readonly options: readonly Pick<
      OptionDraft,
      'id' | 'stableKey' | 'sortOrder' | 'label' | 'description' | 'asset'
    >[];
  })[];
}

export interface PublishedModelSnapshot {
  readonly schemaVersion: 1;
  readonly algorithmVersion: string;
  readonly dimensionWeights: Readonly<Record<string, number>>;
  readonly globalDimensions: readonly GlobalDimensionDefinition[];
  readonly localDimensions: readonly Pick<
    LocalDimensionDraft,
    'id' | 'stableKey' | 'label' | 'lowLabel' | 'highLabel' | 'modelWeight' | 'sortOrder'
  >[];
  readonly optionWeights: readonly Pick<OptionWeightDraft, 'optionId' | 'dimensionId' | 'weight'>[];
  readonly characters: readonly (Pick<
    CharacterDraft,
    | 'id'
    | 'stableKey'
    | 'name'
    | 'shortTitle'
    | 'summary'
    | 'keywords'
    | 'freeExplanation'
    | 'portraitAsset'
    | 'shareAsset'
    | 'profile'
  > & {
    readonly sortOrder: number;
    readonly globalVector: Readonly<Record<AnswerMysteryGlobalDimensionId, number>>;
    readonly localVector: Readonly<Record<string, number>>;
  })[];
}

export interface PublishedResultTemplateSnapshot {
  readonly schemaVersion: 1;
  readonly templates: readonly Pick<
    ResultTemplateDraft,
    | 'id'
    | 'characterId'
    | 'locale'
    | 'headline'
    | 'tagline'
    | 'keywords'
    | 'whyLines'
    | 'freeSummary'
    | 'deepReportPreview'
    | 'shareLine'
  >[];
  readonly commercial: Pick<
    CommercialDisplayConfigDraft,
    | 'freeResultEnabled'
    | 'deepReportEnabled'
    | 'displayPrice'
    | 'currency'
    | 'paywallTitle'
    | 'paywallDescription'
  >;
}

export interface PublishedTestVersion {
  readonly id: string;
  readonly testId: string;
  readonly versionNumber: number;
  readonly sourceDraftRevision: number;
  readonly snapshot: PublishedTestSnapshot;
  readonly createdAt: StudioInstant;
}

export interface PublishedModelVersion {
  readonly id: string;
  readonly testId: string;
  readonly versionNumber: number;
  readonly sourceDraftRevision: number;
  readonly snapshot: PublishedModelSnapshot;
  readonly createdAt: StudioInstant;
}

export interface PublishedResultTemplateVersion {
  readonly id: string;
  readonly testId: string;
  readonly versionNumber: number;
  readonly sourceDraftRevision: number;
  readonly snapshot: PublishedResultTemplateSnapshot;
  readonly createdAt: StudioInstant;
}

export interface PublicationRecord {
  readonly id: string;
  readonly testId: string;
  readonly versionNumber: number;
  readonly testVersionId: string;
  readonly modelVersionId: string;
  readonly resultTemplateVersionId: string;
  readonly status: 'internal' | 'published';
  readonly notes: string;
  readonly idempotencyKey: string;
  readonly requestFingerprint: string;
  readonly publishedAt: StudioInstant;
  readonly publishedBy: string;
}

export interface CurrentPublicationPointer {
  readonly testId: string;
  readonly publicationId: string;
  readonly updatedAt: StudioInstant;
}

export type AuditAction =
  | 'LOCAL_PREVIEW'
  | 'ADMIN_LOGIN'
  | 'ADMIN_BOOTSTRAP'
  | 'ADMIN_LOGOUT'
  | 'CREATE_ADMIN'
  | 'ASSIGN_ADMIN_ROLE'
  | 'DISABLE_ADMIN'
  | 'SAVE_PRODUCT'
  | 'SAVE_OFFER'
  | 'SAVE_REWARD_RULE'
  | 'REFUND_ORDER'
  | 'CREATE_WORLD'
  | 'UPDATE_WORLD'
  | 'CREATE_TEST'
  | 'UPDATE_TEST'
  | 'DUPLICATE_TEST'
  | 'CREATE_QUESTION'
  | 'UPDATE_QUESTION'
  | 'DUPLICATE_QUESTION'
  | 'DELETE_QUESTION'
  | 'REORDER_QUESTIONS'
  | 'CREATE_OPTION'
  | 'UPDATE_OPTION'
  | 'DELETE_OPTION'
  | 'UPDATE_OPTION_WEIGHT'
  | 'CREATE_CHARACTER'
  | 'UPDATE_CHARACTER'
  | 'UPDATE_CHARACTER_VECTOR'
  | 'UPDATE_RESULT_TEMPLATE'
  | 'UPDATE_COMMERCIAL_CONFIG'
  | 'CREATE_ASSET'
  | 'IMPORT_CANONICAL'
  | 'IMPORT_CONTENT_PACK'
  | 'PUBLISH_TEST'
  | 'OFFLINE_TEST';

export interface AuditLogRecord {
  readonly id: string;
  readonly actorId: string;
  readonly actorAdminId?: string;
  readonly roleSnapshot?: StudioRole | null;
  readonly requestId?: string | null;
  readonly resourceType?: string;
  readonly resourceId?: string;
  readonly oldValue?: unknown;
  readonly newValue?: unknown;
  readonly action: AuditAction;
  readonly entityType: string;
  readonly entityId: string;
  readonly before: unknown;
  readonly after: unknown;
  readonly reason: string;
  readonly createdAt: StudioInstant;
}

export interface StudioAuthoringSnapshot {
  readonly worlds: readonly WorldDraft[];
  readonly tests: readonly TestDraft[];
  readonly questions: readonly QuestionDraft[];
  readonly options: readonly OptionDraft[];
  readonly globalDimensions: readonly GlobalDimensionDefinition[];
  readonly localDimensions: readonly LocalDimensionDraft[];
  readonly optionWeights: readonly OptionWeightDraft[];
  readonly testDimensionWeights: readonly TestDimensionWeightDraft[];
  readonly characters: readonly CharacterDraft[];
  readonly testCharacters: readonly TestCharacterDraft[];
  readonly characterVectors: readonly CharacterVectorDraft[];
  readonly localCharacterVectors: readonly LocalCharacterVectorDraft[];
  readonly resultTemplates: readonly ResultTemplateDraft[];
  readonly commercialConfigs: readonly CommercialDisplayConfigDraft[];
  readonly assets: readonly AssetMetadata[];
  readonly canonicalImports: readonly CanonicalImportRecord[];
  readonly contentPackImports: readonly ContentPackImportRecord[];
  readonly testVersions: readonly PublishedTestVersion[];
  readonly modelVersions: readonly PublishedModelVersion[];
  readonly resultTemplateVersions: readonly PublishedResultTemplateVersion[];
  readonly publications: readonly PublicationRecord[];
  readonly currentPublications: readonly CurrentPublicationPointer[];
}

export interface TestAuthoringGraph {
  readonly assets?: readonly AssetMetadata[];
  readonly world: WorldDraft;
  readonly test: TestDraft;
  readonly questions: readonly (QuestionDraft & { readonly options: readonly OptionDraft[] })[];
  readonly globalDimensions: readonly GlobalDimensionDefinition[];
  readonly localDimensions: readonly LocalDimensionDraft[];
  readonly optionWeights: readonly OptionWeightDraft[];
  readonly dimensionWeights: readonly TestDimensionWeightDraft[];
  readonly characters: readonly (CharacterDraft & {
    readonly sortOrder: number;
    readonly vectors: readonly CharacterVectorDraft[];
    readonly localVectors: readonly LocalCharacterVectorDraft[];
    readonly resultTemplate: ResultTemplateDraft | null;
  })[];
  readonly commercial: CommercialDisplayConfigDraft | null;
  readonly integrityIssues: readonly Pick<
    PublicationValidationFinding,
    'code' | 'path' | 'message'
  >[];
}

export type ValidationSeverity = 'blocker' | 'warning';

export interface PublicationValidationFinding {
  readonly code: string;
  readonly severity: ValidationSeverity;
  readonly path: string;
  readonly message: string;
}

export interface PublicationValidationReport {
  readonly valid: boolean;
  readonly draftRevision: number;
  readonly blockers: readonly PublicationValidationFinding[];
  readonly warnings: readonly PublicationValidationFinding[];
}

export interface PublishedContentDefinition {
  readonly publication: PublicationRecord;
  readonly testVersion: PublishedTestVersion;
  readonly modelVersion: PublishedModelVersion;
  readonly resultTemplateVersion: PublishedResultTemplateVersion;
}

export interface PublishedVersionBinding {
  readonly testId: string;
  readonly testVersionId: string;
  readonly modelVersionId: string;
  readonly resultTemplateVersionId: string;
}
