import type {
  AssetMetadata,
  AuditLogRecord,
  CanonicalImportRecord,
  ContentPackImportRecord,
  CharacterDraft,
  CharacterVectorDraft,
  CommercialDisplayConfigDraft,
  CurrentPublicationPointer,
  GlobalDimensionDefinition,
  LocalCharacterVectorDraft,
  LocalDimensionDraft,
  OptionDraft,
  OptionWeightDraft,
  PublicationRecord,
  PublishedContentDefinition,
  PublishedModelVersion,
  PublishedResultTemplateVersion,
  PublishedTestVersion,
  PublishedVersionBinding,
  QuestionDraft,
  ResultTemplateDraft,
  StudioAdminSession,
  StudioAdminUser,
  StudioAuthoringSnapshot,
  TestCharacterDraft,
  TestDimensionWeightDraft,
  TestDraft,
  WorldDraft,
} from './contracts';

export interface StudioAuthoringRepository {
  readSnapshot(): Promise<StudioAuthoringSnapshot>;
  lockTest(testId: string): Promise<TestDraft | undefined>;
  lockPublicationSequence(testId: string): Promise<void>;

  createWorld(value: WorldDraft): Promise<WorldDraft>;
  updateWorld(value: WorldDraft, expectedRevision: number): Promise<WorldDraft | undefined>;
  createTest(value: TestDraft): Promise<TestDraft>;
  updateTest(value: TestDraft, expectedRevision: number): Promise<TestDraft | undefined>;
  touchTest(testId: string, updatedAt: string): Promise<TestDraft>;
  touchTestsForWorld(worldId: string, updatedAt: string): Promise<void>;
  touchTestsForCharacter(characterId: string, updatedAt: string): Promise<void>;

  createQuestion(value: QuestionDraft): Promise<QuestionDraft>;
  updateQuestion(
    value: QuestionDraft,
    expectedRevision: number,
  ): Promise<QuestionDraft | undefined>;
  deleteQuestion(id: string, expectedRevision: number): Promise<QuestionDraft | undefined>;
  createOption(value: OptionDraft): Promise<OptionDraft>;
  updateOption(value: OptionDraft, expectedRevision: number): Promise<OptionDraft | undefined>;
  deleteOption(id: string, expectedRevision: number): Promise<OptionDraft | undefined>;
  replaceOptionWeights(
    optionId: string,
    expectedRevision: number,
    weights: readonly OptionWeightDraft[],
    updatedAt: string,
  ): Promise<OptionDraft | undefined>;

  createLocalDimension(value: LocalDimensionDraft): Promise<LocalDimensionDraft>;
  upsertGlobalDimensions(values: readonly GlobalDimensionDefinition[]): Promise<void>;
  upsertTestDimensionWeights(values: readonly TestDimensionWeightDraft[]): Promise<void>;

  createCharacter(value: CharacterDraft): Promise<CharacterDraft>;
  updateCharacter(
    value: CharacterDraft,
    expectedRevision: number,
  ): Promise<CharacterDraft | undefined>;
  linkCharacterToTest(value: TestCharacterDraft): Promise<TestCharacterDraft>;
  replaceCharacterVectors(
    characterId: string,
    testId: string,
    expectedRevision: number,
    globalVectors: readonly CharacterVectorDraft[],
    localVectors: readonly LocalCharacterVectorDraft[],
    updatedAt: string,
  ): Promise<CharacterDraft | undefined>;
  upsertResultTemplate(
    value: ResultTemplateDraft,
    expectedRevision: number,
  ): Promise<ResultTemplateDraft | undefined>;
  upsertCommercialConfig(
    value: CommercialDisplayConfigDraft,
    expectedRevision: number,
  ): Promise<CommercialDisplayConfigDraft | undefined>;
  createAsset(value: AssetMetadata): Promise<AssetMetadata>;

  findCanonicalImport(sourceHash: string): Promise<CanonicalImportRecord | undefined>;
  createCanonicalImport(value: CanonicalImportRecord): Promise<CanonicalImportRecord>;
  findContentPackImport(
    packId: string,
    packRevision?: number,
  ): Promise<ContentPackImportRecord | undefined>;
  createContentPackImport(value: ContentPackImportRecord): Promise<ContentPackImportRecord>;
  createTestVersion(value: PublishedTestVersion): Promise<PublishedTestVersion>;
  createModelVersion(value: PublishedModelVersion): Promise<PublishedModelVersion>;
  createResultTemplateVersion(
    value: PublishedResultTemplateVersion,
  ): Promise<PublishedResultTemplateVersion>;
  createPublication(value: PublicationRecord): Promise<PublicationRecord>;
  setCurrentPublication(value: CurrentPublicationPointer): Promise<CurrentPublicationPointer>;
  clearCurrentPublication(testId: string): Promise<void>;
  findPublicationByIdempotency(
    testId: string,
    idempotencyKey: string,
  ): Promise<PublicationRecord | undefined>;
  nextPublicationNumber(testId: string): Promise<number>;
  findPublishedBySlug(
    slug: string,
    versionNumber?: number,
  ): Promise<PublishedContentDefinition | undefined>;
  findPublishedByBinding(
    binding: PublishedVersionBinding,
  ): Promise<PublishedContentDefinition | undefined>;
  listCurrentPublished(): Promise<readonly PublishedContentDefinition[]>;

  appendAudit(value: AuditLogRecord): Promise<AuditLogRecord>;
  listAudit(before: string | undefined, limit: number): Promise<readonly AuditLogRecord[]>;
}

export interface StudioAdminRepository {
  listAdmins(): Promise<readonly StudioAdminUser[]>;
  createAdmin(value: StudioAdminUser): Promise<StudioAdminUser>;
  updateAdmin(value: StudioAdminUser): Promise<StudioAdminUser>;
  lockAdminGovernance(): Promise<void>;
  hasCompletedOwnerBootstrap(): Promise<boolean>;
  upsertDevelopmentAdmin(value: StudioAdminUser): Promise<StudioAdminUser>;
  findAdminById(id: string): Promise<StudioAdminUser | undefined>;
  createAdminSession(value: StudioAdminSession): Promise<StudioAdminSession>;
  findAdminSessionByTokenHash(tokenHash: string): Promise<StudioAdminSession | undefined>;
  revokeAdminSession(id: string, revokedAt: string): Promise<void>;
}

export interface StudioRepositories extends StudioAuthoringRepository, StudioAdminRepository {}

export interface StudioUnitOfWork {
  run<T>(work: (repositories: StudioRepositories) => Promise<T>): Promise<T>;
}

export interface StudioPersistence extends StudioRepositories {
  readonly provider: 'postgres';
  readonly unitOfWork: StudioUnitOfWork;
  ping(): Promise<void>;
  close(): Promise<void>;
}

export class StudioRepositoryError extends Error {
  readonly code: 'CONFLICT' | 'NOT_FOUND' | 'UNAVAILABLE';

  constructor(code: StudioRepositoryError['code'], message: string) {
    super(message);
    this.name = 'StudioRepositoryError';
    this.code = code;
  }
}
