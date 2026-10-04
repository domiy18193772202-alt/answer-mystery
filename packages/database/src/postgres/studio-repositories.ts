import {
  sanitizeAuditText,
  sanitizeAuditValue,
  StudioRepositoryError,
  type AssetMetadata,
  type AuditLogRecord,
  type CanonicalImportRecord,
  type CharacterDraft,
  type CharacterVectorDraft,
  type CommercialDisplayConfigDraft,
  type ContentPackImportRecord,
  type CurrentPublicationPointer,
  type GlobalDimensionDefinition,
  type LocalCharacterVectorDraft,
  type LocalDimensionDraft,
  type OptionDraft,
  type OptionWeightDraft,
  type PublicationRecord,
  type PublishedContentDefinition,
  type PublishedModelVersion,
  type PublishedResultTemplateVersion,
  type PublishedTestVersion,
  type QuestionDraft,
  type ResultTemplateDraft,
  type StudioAdminSession,
  type StudioAdminUser,
  type StudioAuthoringSnapshot,
  type StudioRepositories,
  type TestCharacterDraft,
  type TestDimensionWeightDraft,
  type TestDraft,
  type WorldDraft,
} from '@answer-mystery/domain/studio-authoring';
import { and, asc, desc, eq, inArray, lt, max, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import {
  answerMysterySchema,
  publishedModelVersions,
  publishedResultTemplateVersions,
  publishedTestVersions,
  studioAdminSessions,
  studioAdminUsers,
  studioAssets,
  studioAuditLogs,
  studioCanonicalImports,
  studioCharacterVectors,
  studioCharacters,
  studioCommercialConfigs,
  studioContentPackImports,
  studioCurrentPublications,
  studioGlobalDimensions,
  studioLocalCharacterVectors,
  studioLocalDimensions,
  studioOptions,
  studioOptionWeights,
  studioPublications,
  studioQuestions,
  studioResultTemplates,
  studioTestCharacters,
  studioTestDimensionWeights,
  studioTests,
  studioWorlds,
} from './schema';

export type StudioPostgresDatabase = Pick<
  PostgresJsDatabase<typeof answerMysterySchema>,
  'delete' | 'execute' | 'insert' | 'select' | 'update'
>;

function instant(value: string | Date): string {
  return value instanceof Date ? value.toISOString() : value;
}

function nullableInstant(value: string | Date | null): string | null {
  return value === null ? null : instant(value);
}

function dated<T>(row: Record<string, unknown>): T {
  return Object.fromEntries(
    Object.entries(row)
      .filter(
        ([key, value]) =>
          !(
            value === null &&
            ['experience', 'presentation', 'profile', 'sourceMetadata'].includes(key)
          ),
      )
      .map(([key, value]) => [key, value instanceof Date ? value.toISOString() : value]),
  ) as T;
}

function auditRecord(row: Record<string, unknown>): AuditLogRecord {
  const record = dated<AuditLogRecord>(row);
  return {
    ...record,
    actorAdminId: record.actorId,
    resourceType: record.entityType,
    resourceId: record.entityId,
    oldValue: record.before,
    newValue: record.after,
  };
}

const date = (value: string): Date => new Date(value);
const nullableDate = (value: string | null): Date | null => (value === null ? null : date(value));

function postgresMetadata(error: unknown): { code?: string } {
  let current = error;
  for (let depth = 0; depth < 4; depth += 1) {
    if (typeof current !== 'object' || current === null) return {};
    const candidate = current as { code?: unknown; cause?: unknown };
    if (typeof candidate.code === 'string') return { code: candidate.code };
    current = candidate.cause;
  }
  return {};
}

export function throwStudioPostgresError(error: unknown): never {
  if (error instanceof StudioRepositoryError) throw error;
  const { code } = postgresMetadata(error);
  if (code === '23505' || code === '40001' || code === '40P01' || code === '55000') {
    throw new StudioRepositoryError('CONFLICT', 'Studio persistence rejected a conflicting change');
  }
  if (code === '23503') {
    throw new StudioRepositoryError('NOT_FOUND', 'A referenced Studio entity is unavailable');
  }
  if (
    code &&
    (/^[0-9A-Z]{5}$/.test(code) ||
      ['ECONNREFUSED', 'ECONNRESET', 'ENOTFOUND', 'EPIPE', 'ETIMEDOUT'].includes(code))
  ) {
    throw new StudioRepositoryError(
      'UNAVAILABLE',
      'The Studio PostgreSQL operation is unavailable',
    );
  }
  throw error;
}

async function operation<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    return throwStudioPostgresError(error);
  }
}

function required<T>(value: T | undefined, entity: string): T {
  if (value === undefined) throw new StudioRepositoryError('NOT_FOUND', `${entity} is unavailable`);
  return value;
}

async function publishedDefinition(
  database: StudioPostgresDatabase,
  publication: typeof studioPublications.$inferSelect,
): Promise<PublishedContentDefinition> {
  const [[testVersion], [modelVersion], [resultTemplateVersion]] = await Promise.all([
    database
      .select()
      .from(publishedTestVersions)
      .where(eq(publishedTestVersions.id, publication.testVersionId)),
    database
      .select()
      .from(publishedModelVersions)
      .where(eq(publishedModelVersions.id, publication.modelVersionId)),
    database
      .select()
      .from(publishedResultTemplateVersions)
      .where(eq(publishedResultTemplateVersions.id, publication.resultTemplateVersionId)),
  ]);
  if (!testVersion || !modelVersion || !resultTemplateVersion) {
    throw new StudioRepositoryError('UNAVAILABLE', 'A published version tuple is incomplete');
  }
  return {
    publication: dated<PublicationRecord>(publication),
    testVersion: dated<PublishedTestVersion>(testVersion),
    modelVersion: dated<PublishedModelVersion>(modelVersion),
    resultTemplateVersion: dated<PublishedResultTemplateVersion>(resultTemplateVersion),
  };
}

export function createPostgresStudioRepositories(
  database: StudioPostgresDatabase,
): StudioRepositories {
  return {
    async readSnapshot() {
      return operation(async () => {
        const [
          worlds,
          tests,
          questions,
          options,
          globalDimensions,
          localDimensions,
          optionWeights,
          testDimensionWeights,
          characters,
          testCharacters,
          characterVectors,
          localCharacterVectors,
          resultTemplates,
          commercialConfigs,
          assets,
          canonicalImports,
          contentPackImports,
          testVersions,
          modelVersions,
          resultTemplateVersions,
          publications,
          currentPublications,
        ] = await Promise.all([
          database
            .select()
            .from(studioWorlds)
            .orderBy(asc(studioWorlds.sortOrder), asc(studioWorlds.id)),
          database
            .select()
            .from(studioTests)
            .orderBy(asc(studioTests.createdAt), asc(studioTests.id)),
          database
            .select()
            .from(studioQuestions)
            .orderBy(asc(studioQuestions.testId), asc(studioQuestions.sortOrder)),
          database
            .select()
            .from(studioOptions)
            .orderBy(asc(studioOptions.questionId), asc(studioOptions.sortOrder)),
          database
            .select()
            .from(studioGlobalDimensions)
            .orderBy(asc(studioGlobalDimensions.sortOrder)),
          database
            .select()
            .from(studioLocalDimensions)
            .orderBy(asc(studioLocalDimensions.testId), asc(studioLocalDimensions.sortOrder)),
          database
            .select()
            .from(studioOptionWeights)
            .orderBy(asc(studioOptionWeights.optionId), asc(studioOptionWeights.dimensionId)),
          database
            .select()
            .from(studioTestDimensionWeights)
            .orderBy(
              asc(studioTestDimensionWeights.testId),
              asc(studioTestDimensionWeights.dimensionId),
            ),
          database
            .select()
            .from(studioCharacters)
            .orderBy(asc(studioCharacters.worldId), asc(studioCharacters.stableKey)),
          database
            .select()
            .from(studioTestCharacters)
            .orderBy(asc(studioTestCharacters.testId), asc(studioTestCharacters.sortOrder)),
          database
            .select()
            .from(studioCharacterVectors)
            .orderBy(
              asc(studioCharacterVectors.characterId),
              asc(studioCharacterVectors.dimensionId),
            ),
          database
            .select()
            .from(studioLocalCharacterVectors)
            .orderBy(
              asc(studioLocalCharacterVectors.characterId),
              asc(studioLocalCharacterVectors.dimensionId),
            ),
          database
            .select()
            .from(studioResultTemplates)
            .orderBy(asc(studioResultTemplates.characterId), asc(studioResultTemplates.locale)),
          database
            .select()
            .from(studioCommercialConfigs)
            .orderBy(asc(studioCommercialConfigs.testId)),
          database.select().from(studioAssets).orderBy(asc(studioAssets.stableKey)),
          database
            .select()
            .from(studioCanonicalImports)
            .orderBy(asc(studioCanonicalImports.importedAt)),
          database
            .select()
            .from(studioContentPackImports)
            .orderBy(
              asc(studioContentPackImports.packId),
              asc(studioContentPackImports.packRevision),
            ),
          database
            .select()
            .from(publishedTestVersions)
            .orderBy(asc(publishedTestVersions.testId), asc(publishedTestVersions.versionNumber)),
          database
            .select()
            .from(publishedModelVersions)
            .orderBy(asc(publishedModelVersions.testId), asc(publishedModelVersions.versionNumber)),
          database
            .select()
            .from(publishedResultTemplateVersions)
            .orderBy(
              asc(publishedResultTemplateVersions.testId),
              asc(publishedResultTemplateVersions.versionNumber),
            ),
          database
            .select()
            .from(studioPublications)
            .orderBy(asc(studioPublications.testId), asc(studioPublications.versionNumber)),
          database
            .select()
            .from(studioCurrentPublications)
            .orderBy(asc(studioCurrentPublications.testId)),
        ]);

        return {
          worlds: worlds.map((row) => dated<WorldDraft>(row)),
          tests: tests.map((row) => dated<TestDraft>(row)),
          questions: questions.map((row) => dated<QuestionDraft>(row)),
          options: options.map((row) => dated<OptionDraft>(row)),
          globalDimensions: globalDimensions.map((row) => row as GlobalDimensionDefinition),
          localDimensions: localDimensions.map((row) => dated<LocalDimensionDraft>(row)),
          optionWeights: optionWeights.map((row) => dated<OptionWeightDraft>(row)),
          testDimensionWeights: testDimensionWeights.map((row) =>
            dated<TestDimensionWeightDraft>(row),
          ),
          characters: characters.map((row) => dated<CharacterDraft>(row)),
          testCharacters: testCharacters as readonly TestCharacterDraft[],
          characterVectors: characterVectors.map((row) => dated<CharacterVectorDraft>(row)),
          localCharacterVectors: localCharacterVectors.map((row) =>
            dated<LocalCharacterVectorDraft>(row),
          ),
          resultTemplates: resultTemplates.map((row) => dated<ResultTemplateDraft>(row)),
          commercialConfigs: commercialConfigs.map((row) =>
            dated<CommercialDisplayConfigDraft>(row),
          ),
          assets: assets.map((row) => dated<AssetMetadata>(row)),
          canonicalImports: canonicalImports.map((row) => dated<CanonicalImportRecord>(row)),
          contentPackImports: contentPackImports.map((row) => dated<ContentPackImportRecord>(row)),
          testVersions: testVersions.map((row) => dated<PublishedTestVersion>(row)),
          modelVersions: modelVersions.map((row) => dated<PublishedModelVersion>(row)),
          resultTemplateVersions: resultTemplateVersions.map((row) =>
            dated<PublishedResultTemplateVersion>(row),
          ),
          publications: publications.map((row) => dated<PublicationRecord>(row)),
          currentPublications: currentPublications.map((row) =>
            dated<CurrentPublicationPointer>(row),
          ),
        } satisfies StudioAuthoringSnapshot;
      });
    },

    async lockTest(testId) {
      return operation(async () => {
        const [row] = await database
          .select()
          .from(studioTests)
          .where(eq(studioTests.id, testId))
          .for('update');
        return row ? dated<TestDraft>(row) : undefined;
      });
    },

    async lockPublicationSequence(testId) {
      return operation(async () => {
        await database.execute(sql`select pg_advisory_xact_lock(hashtext(${testId}))`);
      });
    },

    async createWorld(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioWorlds)
          .values({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .returning();
        return dated<WorldDraft>(row);
      });
    },

    async updateWorld(value, expectedRevision) {
      return operation(async () => {
        const [row] = await database
          .update(studioWorlds)
          .set({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .where(and(eq(studioWorlds.id, value.id), eq(studioWorlds.revision, expectedRevision)))
          .returning();
        return row ? dated<WorldDraft>(row) : undefined;
      });
    },

    async createTest(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioTests)
          .values({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .returning();
        return dated<TestDraft>(row);
      });
    },

    async updateTest(value, expectedRevision) {
      return operation(async () => {
        const [row] = await database
          .update(studioTests)
          .set({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .where(and(eq(studioTests.id, value.id), eq(studioTests.revision, expectedRevision)))
          .returning();
        return row ? dated<TestDraft>(row) : undefined;
      });
    },

    async touchTest(testId, updatedAt) {
      return operation(async () => {
        const [row] = await database
          .update(studioTests)
          .set({ revision: sql`${studioTests.revision} + 1`, updatedAt: date(updatedAt) })
          .where(eq(studioTests.id, testId))
          .returning();
        return dated<TestDraft>(required(row, 'Test'));
      });
    },

    async touchTestsForWorld(worldId, updatedAt) {
      return operation(async () => {
        await database
          .update(studioTests)
          .set({ revision: sql`${studioTests.revision} + 1`, updatedAt: date(updatedAt) })
          .where(eq(studioTests.worldId, worldId));
      });
    },

    async touchTestsForCharacter(characterId, updatedAt) {
      return operation(async () => {
        await database
          .update(studioTests)
          .set({ revision: sql`${studioTests.revision} + 1`, updatedAt: date(updatedAt) })
          .where(sql`${studioTests.id} in (
            select ${studioTestCharacters.testId}
            from ${studioTestCharacters}
            where ${studioTestCharacters.characterId} = ${characterId}
          )`);
      });
    },

    async createQuestion(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioQuestions)
          .values({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .returning();
        return dated<QuestionDraft>(row);
      });
    },

    async updateQuestion(value, expectedRevision) {
      return operation(async () => {
        const [row] = await database
          .update(studioQuestions)
          .set({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .where(
            and(eq(studioQuestions.id, value.id), eq(studioQuestions.revision, expectedRevision)),
          )
          .returning();
        return row ? dated<QuestionDraft>(row) : undefined;
      });
    },

    async deleteQuestion(id, expectedRevision) {
      return operation(async () => {
        const childOptions = await database
          .select({ id: studioOptions.id })
          .from(studioOptions)
          .where(eq(studioOptions.questionId, id));
        for (const option of childOptions)
          await database
            .delete(studioOptionWeights)
            .where(eq(studioOptionWeights.optionId, option.id));
        await database.delete(studioOptions).where(eq(studioOptions.questionId, id));
        const [row] = await database
          .delete(studioQuestions)
          .where(and(eq(studioQuestions.id, id), eq(studioQuestions.revision, expectedRevision)))
          .returning();
        return row ? dated<QuestionDraft>(row) : undefined;
      });
    },

    async createOption(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioOptions)
          .values({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .returning();
        return dated<OptionDraft>(row);
      });
    },

    async updateOption(value, expectedRevision) {
      return operation(async () => {
        const [row] = await database
          .update(studioOptions)
          .set({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .where(and(eq(studioOptions.id, value.id), eq(studioOptions.revision, expectedRevision)))
          .returning();
        return row ? dated<OptionDraft>(row) : undefined;
      });
    },

    async deleteOption(id, expectedRevision) {
      return operation(async () => {
        await database.delete(studioOptionWeights).where(eq(studioOptionWeights.optionId, id));
        const [row] = await database
          .delete(studioOptions)
          .where(and(eq(studioOptions.id, id), eq(studioOptions.revision, expectedRevision)))
          .returning();
        return row ? dated<OptionDraft>(row) : undefined;
      });
    },

    async replaceOptionWeights(optionId, expectedRevision, weights, updatedAt) {
      return operation(async () => {
        const [option] = await database
          .update(studioOptions)
          .set({ revision: sql`${studioOptions.revision} + 1`, updatedAt: date(updatedAt) })
          .where(and(eq(studioOptions.id, optionId), eq(studioOptions.revision, expectedRevision)))
          .returning();
        if (!option) return undefined;
        await database
          .delete(studioOptionWeights)
          .where(eq(studioOptionWeights.optionId, optionId));
        if (weights.length > 0)
          await database.insert(studioOptionWeights).values(
            weights.map((weight) => ({
              ...weight,
              createdAt: date(weight.createdAt),
              updatedAt: date(weight.updatedAt),
            })),
          );
        return dated<OptionDraft>(option);
      });
    },

    async createLocalDimension(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioLocalDimensions)
          .values({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .returning();
        return dated<LocalDimensionDraft>(row);
      });
    },

    async upsertGlobalDimensions(values) {
      return operation(async () => {
        if (values.length === 0) return;
        await database
          .insert(studioGlobalDimensions)
          .values([...values])
          .onConflictDoNothing();
      });
    },

    async upsertTestDimensionWeights(values) {
      return operation(async () => {
        if (values.length === 0) return;
        for (const value of values) {
          await database
            .insert(studioTestDimensionWeights)
            .values({
              ...value,
              createdAt: date(value.createdAt),
              updatedAt: date(value.updatedAt),
            })
            .onConflictDoUpdate({
              target: [studioTestDimensionWeights.testId, studioTestDimensionWeights.dimensionId],
              set: { weight: value.weight, updatedAt: date(value.updatedAt) },
            });
        }
      });
    },

    async createCharacter(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioCharacters)
          .values({
            ...value,
            keywords: [...value.keywords],
            createdAt: date(value.createdAt),
            updatedAt: date(value.updatedAt),
          })
          .returning();
        return dated<CharacterDraft>(row);
      });
    },

    async updateCharacter(value, expectedRevision) {
      return operation(async () => {
        const [row] = await database
          .update(studioCharacters)
          .set({
            ...value,
            keywords: [...value.keywords],
            createdAt: date(value.createdAt),
            updatedAt: date(value.updatedAt),
          })
          .where(
            and(eq(studioCharacters.id, value.id), eq(studioCharacters.revision, expectedRevision)),
          )
          .returning();
        return row ? dated<CharacterDraft>(row) : undefined;
      });
    },

    async linkCharacterToTest(value) {
      return operation(async () => {
        const [row] = await database.insert(studioTestCharacters).values(value).returning();
        return row as TestCharacterDraft;
      });
    },

    async replaceCharacterVectors(
      characterId,
      testId,
      expectedRevision,
      globalVectors,
      localVectors,
      updatedAt,
    ) {
      return operation(async () => {
        const [character] = await database
          .update(studioCharacters)
          .set({ revision: sql`${studioCharacters.revision} + 1`, updatedAt: date(updatedAt) })
          .where(
            and(
              eq(studioCharacters.id, characterId),
              eq(studioCharacters.revision, expectedRevision),
            ),
          )
          .returning();
        if (!character) return undefined;
        await database
          .delete(studioCharacterVectors)
          .where(eq(studioCharacterVectors.characterId, characterId));
        await database
          .delete(studioLocalCharacterVectors)
          .where(
            and(
              eq(studioLocalCharacterVectors.characterId, characterId),
              eq(studioLocalCharacterVectors.testId, testId),
            ),
          );
        if (globalVectors.length > 0)
          await database
            .insert(studioCharacterVectors)
            .values(
              globalVectors.map((vector) => ({ ...vector, updatedAt: date(vector.updatedAt) })),
            );
        if (localVectors.length > 0)
          await database
            .insert(studioLocalCharacterVectors)
            .values(
              localVectors.map((vector) => ({ ...vector, updatedAt: date(vector.updatedAt) })),
            );
        return dated<CharacterDraft>(character);
      });
    },

    async upsertResultTemplate(value, expectedRevision) {
      return operation(async () => {
        if (expectedRevision === 0) {
          const [row] = await database
            .insert(studioResultTemplates)
            .values({
              ...value,
              keywords: [...value.keywords],
              whyLines: [...value.whyLines],
              createdAt: date(value.createdAt),
              updatedAt: date(value.updatedAt),
            })
            .returning();
          return dated<ResultTemplateDraft>(row);
        }
        const [row] = await database
          .update(studioResultTemplates)
          .set({
            ...value,
            keywords: [...value.keywords],
            whyLines: [...value.whyLines],
            createdAt: date(value.createdAt),
            updatedAt: date(value.updatedAt),
          })
          .where(
            and(
              eq(studioResultTemplates.id, value.id),
              eq(studioResultTemplates.revision, expectedRevision),
            ),
          )
          .returning();
        return row ? dated<ResultTemplateDraft>(row) : undefined;
      });
    },

    async upsertCommercialConfig(value, expectedRevision) {
      return operation(async () => {
        if (expectedRevision === 0) {
          const [row] = await database
            .insert(studioCommercialConfigs)
            .values({
              ...value,
              createdAt: date(value.createdAt),
              updatedAt: date(value.updatedAt),
            })
            .returning();
          return dated<CommercialDisplayConfigDraft>(row);
        }
        const [row] = await database
          .update(studioCommercialConfigs)
          .set({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .where(
            and(
              eq(studioCommercialConfigs.testId, value.testId),
              eq(studioCommercialConfigs.revision, expectedRevision),
            ),
          )
          .returning();
        return row ? dated<CommercialDisplayConfigDraft>(row) : undefined;
      });
    },

    async createAsset(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioAssets)
          .values({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .returning();
        return dated<AssetMetadata>(row);
      });
    },

    async findCanonicalImport(sourceHash) {
      return operation(async () => {
        const [row] = await database
          .select()
          .from(studioCanonicalImports)
          .where(eq(studioCanonicalImports.sourceHash, sourceHash));
        return row ? dated<CanonicalImportRecord>(row) : undefined;
      });
    },

    async createCanonicalImport(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioCanonicalImports)
          .values({ ...value, importedAt: date(value.importedAt) })
          .returning();
        return dated<CanonicalImportRecord>(row);
      });
    },

    async findContentPackImport(packId, packRevision) {
      return operation(async () => {
        const query = database
          .select()
          .from(studioContentPackImports)
          .where(
            packRevision === undefined
              ? eq(studioContentPackImports.packId, packId)
              : and(
                  eq(studioContentPackImports.packId, packId),
                  eq(studioContentPackImports.packRevision, packRevision),
                ),
          )
          .orderBy(desc(studioContentPackImports.packRevision))
          .limit(1);
        const [row] = await query;
        return row ? dated<ContentPackImportRecord>(row) : undefined;
      });
    },

    async createContentPackImport(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioContentPackImports)
          .values({ ...value, importedAt: date(value.importedAt) })
          .returning();
        return dated<ContentPackImportRecord>(row);
      });
    },

    async createTestVersion(value) {
      return operation(async () => {
        const [row] = await database
          .insert(publishedTestVersions)
          .values({ ...value, createdAt: date(value.createdAt) })
          .returning();
        return dated<PublishedTestVersion>(row);
      });
    },

    async createModelVersion(value) {
      return operation(async () => {
        const [row] = await database
          .insert(publishedModelVersions)
          .values({ ...value, createdAt: date(value.createdAt) })
          .returning();
        return dated<PublishedModelVersion>(row);
      });
    },

    async createResultTemplateVersion(value) {
      return operation(async () => {
        const [row] = await database
          .insert(publishedResultTemplateVersions)
          .values({ ...value, createdAt: date(value.createdAt) })
          .returning();
        return dated<PublishedResultTemplateVersion>(row);
      });
    },

    async createPublication(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioPublications)
          .values({ ...value, publishedAt: date(value.publishedAt) })
          .returning();
        return dated<PublicationRecord>(row);
      });
    },

    async setCurrentPublication(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioCurrentPublications)
          .values({ ...value, updatedAt: date(value.updatedAt) })
          .onConflictDoUpdate({
            target: studioCurrentPublications.testId,
            set: { publicationId: value.publicationId, updatedAt: date(value.updatedAt) },
          })
          .returning();
        return dated<CurrentPublicationPointer>(row);
      });
    },

    async clearCurrentPublication(testId) {
      return operation(async () => {
        await database
          .delete(studioCurrentPublications)
          .where(eq(studioCurrentPublications.testId, testId));
      });
    },

    async findPublicationByIdempotency(testId, idempotencyKey) {
      return operation(async () => {
        const [row] = await database
          .select()
          .from(studioPublications)
          .where(
            and(
              eq(studioPublications.testId, testId),
              eq(studioPublications.idempotencyKey, idempotencyKey),
            ),
          );
        return row ? dated<PublicationRecord>(row) : undefined;
      });
    },

    async nextPublicationNumber(testId) {
      return operation(async () => {
        const [row] = await database
          .select({ value: max(studioPublications.versionNumber) })
          .from(studioPublications)
          .where(eq(studioPublications.testId, testId));
        return (row?.value ?? 0) + 1;
      });
    },

    async findPublishedBySlug(slug, versionNumber) {
      return operation(async () => {
        const [test] = await database
          .select({ id: studioTests.id })
          .from(studioTests)
          .where(eq(studioTests.slug, slug));
        if (!test) return undefined;
        let publication: typeof studioPublications.$inferSelect | undefined;
        if (versionNumber !== undefined) {
          [publication] = await database
            .select()
            .from(studioPublications)
            .where(
              and(
                eq(studioPublications.testId, test.id),
                eq(studioPublications.versionNumber, versionNumber),
                eq(studioPublications.status, 'published'),
              ),
            );
        } else {
          const [pointer] = await database
            .select()
            .from(studioCurrentPublications)
            .where(eq(studioCurrentPublications.testId, test.id));
          if (!pointer) return undefined;
          [publication] = await database
            .select()
            .from(studioPublications)
            .where(eq(studioPublications.id, pointer.publicationId));
        }
        if (!publication) return undefined;
        return publishedDefinition(database, publication);
      });
    },

    async findPublishedByBinding(binding) {
      return operation(async () => {
        const [publication] = await database
          .select()
          .from(studioPublications)
          .where(
            and(
              eq(studioPublications.testId, binding.testId),
              eq(studioPublications.testVersionId, binding.testVersionId),
              eq(studioPublications.modelVersionId, binding.modelVersionId),
              eq(studioPublications.resultTemplateVersionId, binding.resultTemplateVersionId),
              eq(studioPublications.status, 'published'),
            ),
          );
        return publication ? publishedDefinition(database, publication) : undefined;
      });
    },

    async listCurrentPublished() {
      return operation(async () => {
        const pointers = await database
          .select()
          .from(studioCurrentPublications)
          .orderBy(asc(studioCurrentPublications.testId));
        if (pointers.length === 0) return [];
        const publications = await database
          .select()
          .from(studioPublications)
          .where(
            inArray(
              studioPublications.id,
              pointers.map((pointer) => pointer.publicationId),
            ),
          );
        const byId = new Map(publications.map((publication) => [publication.id, publication]));
        return Promise.all(
          pointers.map((pointer) => {
            const publication = byId.get(pointer.publicationId);
            if (!publication) {
              throw new StudioRepositoryError(
                'UNAVAILABLE',
                'A current publication pointer is incomplete',
              );
            }
            return publishedDefinition(database, publication);
          }),
        );
      });
    },

    async appendAudit(value) {
      return operation(async () => {
        const [admin] = await database
          .select({ role: studioAdminUsers.role })
          .from(studioAdminUsers)
          .where(eq(studioAdminUsers.id, value.actorId));
        const sanitized = {
          ...value,
          roleSnapshot: value.roleSnapshot ?? admin?.role ?? null,
          requestId: value.requestId ?? crypto.randomUUID(),
          before: sanitizeAuditValue(value.before),
          after: sanitizeAuditValue(value.after),
          reason: sanitizeAuditText(value.reason),
        };
        const [row] = await database
          .insert(studioAuditLogs)
          .values({ ...sanitized, createdAt: date(sanitized.createdAt) })
          .returning();
        return auditRecord(row);
      });
    },

    async listAudit(before, limit) {
      return operation(async () => {
        const query = database.select().from(studioAuditLogs);
        const rows = before
          ? await query
              .where(lt(studioAuditLogs.createdAt, date(before)))
              .orderBy(desc(studioAuditLogs.createdAt), desc(studioAuditLogs.id))
              .limit(limit)
          : await query
              .orderBy(desc(studioAuditLogs.createdAt), desc(studioAuditLogs.id))
              .limit(limit);
        return rows.map(auditRecord);
      });
    },

    async lockAdminGovernance() {
      await database.execute(
        sql`select pg_advisory_xact_lock(hashtext('studio-admin-governance'))`,
      );
    },
    async listAdmins() {
      const rows = await database
        .select()
        .from(studioAdminUsers)
        .orderBy(asc(studioAdminUsers.createdAt), asc(studioAdminUsers.id));
      return rows.map((row) => dated<StudioAdminUser>(row));
    },
    async hasCompletedOwnerBootstrap() {
      const rows = await database
        .select({ id: studioAuditLogs.id })
        .from(studioAuditLogs)
        .where(
          and(
            eq(studioAuditLogs.action, 'ADMIN_BOOTSTRAP'),
            eq(studioAuditLogs.entityType, 'ADMIN_BOOTSTRAP'),
            eq(studioAuditLogs.entityId, 'production-owner-bootstrap'),
            sql`${studioAuditLogs.after}->>'result' = 'SUCCEEDED'`,
            sql`${studioAuditLogs.after}->>'permanentlyDisabled' = 'true'`,
          ),
        )
        .limit(1);
      return rows.length > 0;
    },
    async createAdmin(value) {
      const [row] = await database
        .insert(studioAdminUsers)
        .values({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
        .returning();
      return dated<StudioAdminUser>(row);
    },
    async updateAdmin(value) {
      const [row] = await database
        .update(studioAdminUsers)
        .set({
          displayName: value.displayName,
          role: value.role,
          status: value.status,
          updatedAt: date(value.updatedAt),
        })
        .where(eq(studioAdminUsers.id, value.id))
        .returning();
      if (!row) throw new StudioRepositoryError('NOT_FOUND', '管理员不存在');
      if (value.status === 'disabled')
        await database
          .update(studioAdminSessions)
          .set({ revokedAt: date(value.updatedAt) })
          .where(eq(studioAdminSessions.adminUserId, value.id));
      return dated<StudioAdminUser>(row);
    },
    async upsertDevelopmentAdmin(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioAdminUsers)
          .values({ ...value, createdAt: date(value.createdAt), updatedAt: date(value.updatedAt) })
          .onConflictDoNothing()
          .returning();
        if (row) return dated<StudioAdminUser>(row);
        const [existing] = await database
          .select()
          .from(studioAdminUsers)
          .where(eq(studioAdminUsers.id, value.id));
        return dated<StudioAdminUser>(existing);
      });
    },

    async findAdminById(id) {
      return operation(async () => {
        const [row] = await database
          .select()
          .from(studioAdminUsers)
          .where(eq(studioAdminUsers.id, id));
        return row ? dated<StudioAdminUser>(row) : undefined;
      });
    },

    async createAdminSession(value) {
      return operation(async () => {
        const [row] = await database
          .insert(studioAdminSessions)
          .values({
            ...value,
            createdAt: date(value.createdAt),
            expiresAt: date(value.expiresAt),
            revokedAt: nullableDate(value.revokedAt),
          })
          .returning();
        return { ...dated<StudioAdminSession>(row), revokedAt: nullableInstant(row.revokedAt) };
      });
    },

    async findAdminSessionByTokenHash(tokenHash) {
      return operation(async () => {
        const [row] = await database
          .select()
          .from(studioAdminSessions)
          .where(eq(studioAdminSessions.tokenHash, tokenHash));
        return row
          ? { ...dated<StudioAdminSession>(row), revokedAt: nullableInstant(row.revokedAt) }
          : undefined;
      });
    },

    async revokeAdminSession(id, revokedAt) {
      return operation(async () => {
        await database
          .update(studioAdminSessions)
          .set({ revokedAt: date(revokedAt) })
          .where(eq(studioAdminSessions.id, id));
      });
    },
  };
}
