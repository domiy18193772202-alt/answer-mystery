import { authorizeStudio } from './studio-permission';
import { createHash } from 'node:crypto';
import {
  ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS,
  sanitizeAuditText,
  sanitizeAuditValue,
  type ContentPackImportRecord,
  type StudioActor,
  type StudioPersistence,
  type StudioRepositories,
} from '@answer-mystery/domain';
import {
  contentPackSchema,
  worldExperienceSchema,
  questionPresentationSchema,
  characterProfileSchema,
  type ContentPack,
} from '@answer-mystery/schemas';
import { isSafeAssetUrl } from './asset-url-security';
import { StudioApplicationError } from './studio-errors';
import { testGraphFromSnapshot } from './studio-graph';

export interface ContentPackCounts {
  readonly worlds: 1;
  readonly tests: 1;
  readonly questions: number;
  readonly options: number;
  readonly characters: number;
}

export interface ContentPackValidationResult extends ContentPackCounts {
  readonly valid: true;
  readonly packId: string;
  readonly packRevision: number;
  readonly contentHash: string;
}

export interface ContentPackDryRunResult extends ContentPackValidationResult {
  readonly outcome: 'ready' | 'already_imported';
  readonly changes: readonly string[];
}

export interface ContentPackImportResult extends ContentPackValidationResult {
  readonly outcome: 'imported' | 'already_imported';
  readonly record: ContentPackImportRecord;
}

export interface ContentPackServiceDependencies {
  readonly persistence: StudioPersistence;
  readonly now?: () => string;
  readonly createId?: () => string;
}

type PackIssue = { readonly path: string; readonly code: string; readonly message: string };

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  return `{${Object.entries(value as Record<string, unknown>)
    .filter(([, child]) => child !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, child]) => `${JSON.stringify(key)}:${stableJson(child)}`)
    .join(',')}}`;
}

export function contentPackHash(pack: Omit<ContentPack, 'contentHash'> | ContentPack): string {
  const { contentHash: _ignored, ...payload } = pack as ContentPack;
  void _ignored;
  return `sha256:${createHash('sha256').update(stableJson(payload)).digest('hex')}`;
}

export function withContentPackHash(pack: Omit<ContentPack, 'contentHash'>): ContentPack {
  return contentPackSchema.parse({ ...pack, contentHash: contentPackHash(pack) });
}

function counts(pack: ContentPack): ContentPackCounts {
  return {
    worlds: 1,
    tests: 1,
    questions: pack.questions.length,
    options: pack.questions.reduce((total, question) => total + question.options.length, 0),
    characters: pack.characters.length,
  };
}

function duplicateIssues(values: readonly string[], path: string): PackIssue[] {
  const seen = new Set<string>();
  const duplicates = new Set<string>();
  for (const value of values) (seen.has(value) ? duplicates : seen).add(value);
  return [...duplicates].map((value) => ({
    path,
    code: 'DUPLICATE_ID',
    message: `${value} is duplicated`,
  }));
}

function semanticIssues(pack: ContentPack): readonly PackIssue[] {
  const issues: PackIssue[] = [];
  if (
    pack.packSchemaVersion === 1 &&
    (pack.reuseWorldRevision ||
      pack.test.experience ||
      pack.questions.some((q) => q.type !== 'single-choice'))
  ) {
    issues.push({
      path: 'packSchemaVersion',
      code: 'V2_REQUIRED',
      message: 'New experience and typed questions require a version 2 Content Pack',
    });
  }
  if (
    pack.packSchemaVersion === 2 &&
    (!pack.test.experience ||
      pack.test.experience.worldId !== pack.world.id ||
      pack.test.experience.questionCount !== pack.questions.length ||
      pack.characters.some(
        (c) => !c.profile || c.profile.characterId !== c.id || c.profile.worldId !== c.worldId,
      ))
  ) {
    issues.push({
      path: 'test.experience',
      code: 'INCOMPLETE_WORLD_EXPERIENCE',
      message:
        'A rebuilt pack requires complete world and character profiles with exact ownership and counts',
    });
  }
  if (pack.contentHash !== contentPackHash(pack)) {
    issues.push({
      path: 'contentHash',
      code: 'CONTENT_HASH_MISMATCH',
      message: 'contentHash does not match the canonical transport payload',
    });
  }
  if (pack.test.worldId !== pack.world.id) {
    issues.push({
      path: 'test.worldId',
      code: 'WRONG_TEST_WORLD_RELATION',
      message: 'Test must belong to the pack World',
    });
  }

  issues.push(
    ...duplicateIssues(
      pack.assets.map((asset) => asset.id),
      'assets',
    ),
    ...duplicateIssues(
      pack.localDimensions.map((dimension) => dimension.id),
      'localDimensions',
    ),
    ...duplicateIssues(
      pack.questions.map((question) => question.id),
      'questions',
    ),
    ...duplicateIssues(
      pack.questions.flatMap((question) => question.options.map((option) => option.id)),
      'questions.options',
    ),
    ...duplicateIssues(
      pack.characters.map((character) => character.id),
      'characters',
    ),
    ...duplicateIssues(
      pack.characters.map((character) => character.resultTemplate.id),
      'characters.resultTemplate',
    ),
  );

  const assetIds = new Set(pack.assets.map((asset) => asset.id));
  const referencedAssets = [
    pack.world.coverAsset,
    pack.world.heroAsset,
    pack.test.coverAsset,
    pack.test.heroAsset,
    ...pack.questions.flatMap((question) => question.options.map((option) => option.asset)),
    ...pack.characters.flatMap((character) => [character.portraitAsset, character.shareAsset]),
    ...pack.characters.flatMap((character) => character.profile?.assetRefs ?? []),
    ...pack.assetProvenance.references,
  ].filter((asset): asset is string => asset !== null);
  for (const reference of referencedAssets) {
    if (!assetIds.has(reference)) {
      issues.push({
        path: 'assetProvenance.references',
        code: 'UNKNOWN_ASSET',
        message: `${reference} is not declared by this portable pack`,
      });
    }
  }
  for (const asset of pack.assets) {
    if (asset.sourceMetadata?.sourceUrl && !isSafeAssetUrl(asset.sourceMetadata.sourceUrl)) {
      issues.push({
        path: `assets.${asset.id}.sourceMetadata.sourceUrl`,
        code: 'UNSAFE_SOURCE_URL',
        message: 'Source URL must be public and credential-free',
      });
    }
    if (!isSafeAssetUrl(asset.url)) {
      issues.push({
        path: `assets.${asset.id}.url`,
        code: 'UNSAFE_ASSET_URL',
        message: 'Asset URL is invalid, credential-bearing, sensitive, or traversal-shaped',
      });
    }
  }

  const globalIds = new Set<string>(ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS);
  const suppliedGlobalIds = pack.globalDimensions.map((dimension) => dimension.id);
  issues.push(...duplicateIssues(suppliedGlobalIds, 'globalDimensions'));
  for (const id of ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS) {
    if (!suppliedGlobalIds.includes(id)) {
      issues.push({
        path: 'globalDimensions',
        code: 'MISSING_GLOBAL_DIMENSION',
        message: `${id} is required`,
      });
    }
  }
  const localIds = new Set(pack.localDimensions.map((dimension) => dimension.id));
  const dimensionIds = new Set([...globalIds, ...localIds]);
  const dimensionWeightIds = pack.dimensionWeights.map((weight) => weight.dimensionId);
  issues.push(...duplicateIssues(dimensionWeightIds, 'dimensionWeights'));
  for (const dimensionId of dimensionIds) {
    if (!dimensionWeightIds.includes(dimensionId)) {
      issues.push({
        path: 'dimensionWeights',
        code: 'MISSING_DIMENSION_WEIGHT',
        message: `${dimensionId} has no Test weight`,
      });
    }
  }
  for (const weight of pack.dimensionWeights) {
    if (!dimensionIds.has(weight.dimensionId)) {
      issues.push({
        path: `dimensionWeights.${weight.dimensionId}`,
        code: 'UNKNOWN_DIMENSION',
        message: 'Test weight references an unknown Dimension',
      });
    }
  }

  const questionSortOrders = pack.questions.map((question) => String(question.sortOrder));
  issues.push(...duplicateIssues(questionSortOrders, 'questions.sortOrder'));
  for (const question of pack.questions) {
    if (question.testId !== pack.test.id) {
      issues.push({
        path: `questions.${question.id}.testId`,
        code: 'WRONG_QUESTION_TEST_RELATION',
        message: 'Question must belong to the pack Test',
      });
    }
    issues.push(
      ...duplicateIssues(
        question.options.map((option) => String(option.sortOrder)),
        `questions.${question.id}.options.sortOrder`,
      ),
    );
    for (const option of question.options) {
      if (option.questionId !== question.id) {
        issues.push({
          path: `questions.${question.id}.options.${option.id}.questionId`,
          code: 'WRONG_QUESTION_OPTION_RELATION',
          message: 'Option must belong to its containing Question',
        });
      }
      for (const weight of option.weights) {
        if (weight.optionId !== option.id) {
          issues.push({
            path: `questions.${question.id}.options.${option.id}.weights`,
            code: 'WRONG_OPTION_WEIGHT_RELATION',
            message: 'Option weight must reference its containing Option',
          });
        }
        if (!dimensionIds.has(weight.dimensionId)) {
          issues.push({
            path: `questions.${question.id}.options.${option.id}.weights.${weight.dimensionId}`,
            code: 'UNKNOWN_DIMENSION',
            message: 'Option weight references an unknown Dimension',
          });
        }
      }
      issues.push(
        ...duplicateIssues(
          option.weights.map((weight) => weight.dimensionId),
          `questions.${question.id}.options.${option.id}.weights`,
        ),
      );
    }
  }

  const localKeys = new Set(pack.localDimensions.map((dimension) => dimension.stableKey));
  for (const dimension of pack.localDimensions) {
    if (dimension.testId !== pack.test.id) {
      issues.push({
        path: `localDimensions.${dimension.id}.testId`,
        code: 'WRONG_LOCAL_DIMENSION_TEST_RELATION',
        message: 'Local Dimension must belong to the pack Test',
      });
    }
  }
  for (const character of pack.characters) {
    if (character.worldId !== pack.world.id || character.testId !== pack.test.id) {
      issues.push({
        path: `characters.${character.id}`,
        code: 'WRONG_CHARACTER_RELATION',
        message: 'Character must belong to and be linked with this World/Test',
      });
    }
    if (character.resultTemplate.characterId !== character.id) {
      issues.push({
        path: `characters.${character.id}.resultTemplate.characterId`,
        code: 'WRONG_RESULT_TEMPLATE_RELATION',
        message: 'ResultTemplate must belong to its containing Character',
      });
    }
    const globalVectorIds = Object.keys(character.globalVector);
    if (
      globalVectorIds.length !== ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS.length ||
      ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS.some((id) => !globalVectorIds.includes(id))
    ) {
      issues.push({
        path: `characters.${character.id}.globalVector`,
        code: 'WRONG_GLOBAL_VECTOR_DIMENSION',
        message: 'Global vector must contain the exact formal eight Dimensions',
      });
    }
    const localVectorIds = Object.keys(character.localVector);
    if (
      localVectorIds.length !== localKeys.size ||
      localVectorIds.some((id) => !localKeys.has(id))
    ) {
      issues.push({
        path: `characters.${character.id}.localVector`,
        code: 'WRONG_LOCAL_VECTOR_DIMENSION',
        message: 'Local vector must contain the exact Test-local Dimensions',
      });
    }
    if (character.resultTemplate.locale !== pack.test.locale) {
      issues.push({
        path: `characters.${character.id}.resultTemplate.locale`,
        code: 'WRONG_RESULT_TEMPLATE_LOCALE',
        message: 'ResultTemplate locale must match the Test locale',
      });
    }
  }
  return issues;
}

function assertSemanticallyValid(pack: ContentPack): void {
  const issues = semanticIssues(pack);
  if (issues.length > 0) {
    throw new StudioApplicationError(
      'VALIDATION_FAILED',
      `Content Pack validation found ${issues.length} blocking issue(s).`,
      { issues },
    );
  }
}

export class ContentPackService {
  private readonly now: () => string;
  private readonly createId: () => string;

  constructor(private readonly dependencies: ContentPackServiceDependencies) {
    this.now = dependencies.now ?? (() => new Date().toISOString());
    this.createId = dependencies.createId ?? (() => crypto.randomUUID());
  }

  validate(input: unknown): ContentPackValidationResult {
    const pack = contentPackSchema.parse(input);
    assertSemanticallyValid(pack);
    return {
      valid: true,
      packId: pack.packId,
      packRevision: pack.packRevision,
      contentHash: pack.contentHash,
      ...counts(pack),
    };
  }

  async dryRun(input: unknown): Promise<ContentPackDryRunResult> {
    const pack = contentPackSchema.parse(input);
    const validation = this.validate(pack);
    return this.dependencies.persistence.unitOfWork.run(async (repositories) => ({
      ...validation,
      ...(await this.inspect(repositories, pack)),
    }));
  }

  async import(actor: StudioActor, input: unknown): Promise<ContentPackImportResult> {
    const pack = contentPackSchema.parse(input);
    const validation = this.validate(pack);
    return this.dependencies.persistence.unitOfWork.run(async (repositories) => {
      await authorizeStudio(repositories, actor, {
        resource: 'TEST',
        action: 'UPDATE',
        scope: 'ALL',
      });
      const inspection = await this.inspect(repositories, pack);
      if (inspection.outcome === 'already_imported') {
        const record = await repositories.findContentPackImport(pack.packId, pack.packRevision);
        if (!record)
          throw new StudioApplicationError('PERSISTENCE_UNAVAILABLE', '导入记录不可用。');
        return { ...validation, outcome: 'already_imported', record };
      }

      const now = this.now();
      const localDimensionIdByStableKey = new Map(
        pack.localDimensions.map((dimension) => [dimension.stableKey, dimension.id]),
      );
      await repositories.upsertGlobalDimensions(pack.globalDimensions);
      for (const asset of pack.assets) {
        await repositories.createAsset({
          id: asset.id,
          stableKey: asset.stableKey,
          kind: asset.kind,
          url: asset.url,
          alt: asset.alt,
          width: asset.width,
          height: asset.height,
          usage: asset.usage,
          ...(asset.sourceMetadata ? { sourceMetadata: asset.sourceMetadata } : {}),
          createdAt: now,
          updatedAt: now,
          revision: 1,
        });
      }
      if (!pack.reuseWorldRevision)
        await repositories.createWorld({
          ...pack.world,
          createdAt: now,
          updatedAt: now,
          revision: 1,
        });
      await repositories.createTest({
        ...pack.test,
        status: 'draft',
        createdAt: now,
        updatedAt: now,
        revision: 1,
      });
      for (const dimension of pack.localDimensions) {
        await repositories.createLocalDimension({
          ...dimension,
          createdAt: now,
          updatedAt: now,
          revision: 1,
        });
      }
      await repositories.upsertTestDimensionWeights(
        pack.dimensionWeights.map((weight) => ({
          testId: pack.test.id,
          ...weight,
          createdAt: now,
          updatedAt: now,
        })),
      );
      for (const question of pack.questions) {
        await repositories.createQuestion({
          id: question.id,
          testId: question.testId,
          stableKey: question.stableKey,
          sortOrder: question.sortOrder,
          type: question.type,
          prompt: question.prompt,
          context: question.context,
          helperText: question.helperText,
          required: question.required,
          questionWeight: question.questionWeight,
          ...(question.presentation ? { presentation: question.presentation } : {}),
          createdAt: now,
          updatedAt: now,
          revision: 1,
        });
        for (const option of question.options) {
          await repositories.createOption({
            id: option.id,
            questionId: option.questionId,
            stableKey: option.stableKey,
            sortOrder: option.sortOrder,
            label: option.label,
            description: option.description,
            asset: option.asset,
            createdAt: now,
            updatedAt: now,
            revision: 1,
          });
          await repositories.replaceOptionWeights(
            option.id,
            1,
            option.weights.map((weight) => ({
              optionId: option.id,
              dimensionId: weight.dimensionId,
              weight: weight.weight,
              createdAt: now,
              updatedAt: now,
            })),
            now,
          );
        }
      }
      for (const character of pack.characters) {
        await repositories.createCharacter({
          id: character.id,
          worldId: character.worldId,
          stableKey: character.stableKey,
          name: character.name,
          shortTitle: character.shortTitle,
          summary: character.summary,
          keywords: character.keywords,
          freeExplanation: character.freeExplanation,
          ...(character.profile ? { profile: character.profile } : {}),
          portraitAsset: character.portraitAsset,
          shareAsset: character.shareAsset,
          status: character.status,
          createdAt: now,
          updatedAt: now,
          revision: 1,
        });
        await repositories.linkCharacterToTest({
          testId: character.testId,
          characterId: character.id,
          sortOrder: character.sortOrder,
        });
        await repositories.replaceCharacterVectors(
          character.id,
          character.testId,
          1,
          ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS.map((dimensionId) => ({
            characterId: character.id,
            dimensionId,
            value: character.globalVector[dimensionId],
            updatedAt: now,
          })),
          Object.entries(character.localVector).map(([stableKey, value]) => ({
            characterId: character.id,
            testId: character.testId,
            dimensionId: localDimensionIdByStableKey.get(stableKey)!,
            value,
            updatedAt: now,
          })),
          now,
        );
        await repositories.upsertResultTemplate(
          {
            ...character.resultTemplate,
            createdAt: now,
            updatedAt: now,
            revision: 1,
          },
          0,
        );
      }
      await repositories.upsertCommercialConfig(
        {
          testId: pack.test.id,
          ...pack.commercial,
          createdAt: now,
          updatedAt: now,
          revision: 1,
        },
        0,
      );

      const record = await repositories.createContentPackImport({
        id: this.createId(),
        packId: pack.packId,
        packRevision: pack.packRevision,
        contentHash: pack.contentHash,
        worldId: pack.world.id,
        testId: pack.test.id,
        importedAt: now,
        importedBy: actor.id,
      });
      await repositories.appendAudit({
        id: this.createId(),
        actorId: actor.id,
        roleSnapshot: actor.role,
        requestId: actor.requestId ?? crypto.randomUUID(),
        action: 'IMPORT_CONTENT_PACK',
        entityType: 'Test',
        entityId: pack.test.id,
        before: null,
        after: sanitizeAuditValue({
          packId: pack.packId,
          packRevision: pack.packRevision,
          contentHash: pack.contentHash,
          provenance: pack.provenance,
          ...counts(pack),
        }),
        reason: sanitizeAuditText(`Import validated Content Pack ${pack.packId}.`),
        createdAt: now,
      });
      return { ...validation, outcome: 'imported', record };
    });
  }

  async exportDraft(
    testId: string,
    input: {
      readonly packId: string;
      readonly packRevision: number;
      readonly source: string;
      readonly rights: string;
      readonly authoringNote: string;
    },
  ): Promise<ContentPack> {
    const snapshot = await this.dependencies.persistence.readSnapshot();
    const graph = testGraphFromSnapshot(snapshot, testId);
    if (!graph) throw new StudioApplicationError('NOT_FOUND', '找不到这个测试。');
    if (!graph.commercial || graph.characters.some((character) => !character.resultTemplate)) {
      throw new StudioApplicationError('VALIDATION_FAILED', '草稿不完整，无法导出 Content Pack。');
    }
    const localStableKeyById = new Map(
      graph.localDimensions.map((dimension) => [dimension.id, dimension.stableKey]),
    );
    const referencedAssetIds = new Set(
      [
        graph.world.coverAsset,
        graph.world.heroAsset,
        graph.test.coverAsset,
        graph.test.heroAsset,
        ...graph.questions.flatMap((question) => question.options.map((option) => option.asset)),
        ...graph.characters.flatMap((character) => [character.portraitAsset, character.shareAsset]),
        ...graph.characters.flatMap((character) => character.profile?.assetRefs ?? []),
      ].filter((asset): asset is string => asset !== null),
    );
    const packWithoutHash: Omit<ContentPack, 'contentHash'> = {
      packSchemaVersion: graph.test.experience ? 2 : 1,
      packId: input.packId,
      packRevision: input.packRevision,
      provenance: {
        source: input.source,
        createdAt: this.now(),
        rights: input.rights,
        authoringNote: input.authoringNote,
      },
      assetProvenance: {
        strategy: 'Studio asset metadata export; verify rights before external reuse',
        references: [...referencedAssetIds].sort(),
      },
      world: {
        id: graph.world.id,
        slug: graph.world.slug,
        name: graph.world.name,
        shortDescription: graph.world.shortDescription,
        longDescription: graph.world.longDescription,
        status: graph.world.status,
        themeKey: graph.world.themeKey,
        coverAsset: graph.world.coverAsset,
        heroAsset: graph.world.heroAsset,
        sortOrder: graph.world.sortOrder,
      },
      test: {
        id: graph.test.id,
        worldId: graph.test.worldId,
        slug: graph.test.slug,
        name: graph.test.name,
        subtitle: graph.test.subtitle,
        description: graph.test.description,
        testType: graph.test.testType,
        status: 'draft',
        estimatedMinutes: graph.test.estimatedMinutes,
        coverAsset: graph.test.coverAsset,
        heroAsset: graph.test.heroAsset,
        locale: graph.test.locale,
        algorithmVersion: 'answer-mystery-weighted-rms-v1',
        ...(graph.test.experience
          ? { experience: worldExperienceSchema.parse(graph.test.experience) }
          : {}),
      },
      globalDimensions: graph.globalDimensions.map((dimension) => ({ ...dimension })),
      localDimensions: graph.localDimensions.map((dimension) => ({
        id: dimension.id,
        testId: dimension.testId,
        stableKey: dimension.stableKey,
        label: dimension.label,
        lowLabel: dimension.lowLabel,
        highLabel: dimension.highLabel,
        modelWeight: dimension.modelWeight,
        sortOrder: dimension.sortOrder,
      })),
      dimensionWeights: graph.dimensionWeights.map((weight) => ({
        dimensionId: weight.dimensionId,
        weight: weight.weight,
      })),
      questions: graph.questions.map((question) => ({
        id: question.id,
        testId: question.testId,
        stableKey: question.stableKey,
        sortOrder: question.sortOrder,
        type: question.type as ContentPack['questions'][number]['type'],
        ...(question.presentation
          ? { presentation: questionPresentationSchema.parse(question.presentation) }
          : {}),
        prompt: question.prompt,
        context: question.context,
        helperText: question.helperText,
        required: question.required,
        questionWeight: question.questionWeight,
        options: question.options.map((option) => ({
          id: option.id,
          questionId: option.questionId,
          stableKey: option.stableKey,
          sortOrder: option.sortOrder,
          label: option.label,
          description: option.description,
          asset: option.asset,
          weights: graph.optionWeights
            .filter((weight) => weight.optionId === option.id)
            .map((weight) => ({
              optionId: weight.optionId,
              dimensionId: weight.dimensionId,
              weight: weight.weight,
            })),
        })),
      })),
      characters: graph.characters.map((character) => ({
        id: character.id,
        worldId: character.worldId,
        testId: graph.test.id,
        stableKey: character.stableKey,
        name: character.name,
        ...(character.profile ? { profile: characterProfileSchema.parse(character.profile) } : {}),
        shortTitle: character.shortTitle,
        summary: character.summary,
        keywords: [...character.keywords] as [string, string, string, string],
        freeExplanation: character.freeExplanation,
        portraitAsset: character.portraitAsset,
        shareAsset: character.shareAsset,
        status: character.status,
        sortOrder: character.sortOrder,
        globalVector: Object.fromEntries(
          character.vectors.map((vector) => [vector.dimensionId, vector.value]),
        ) as ContentPack['characters'][number]['globalVector'],
        localVector: Object.fromEntries(
          character.localVectors.map((vector) => [
            localStableKeyById.get(vector.dimensionId) ?? vector.dimensionId,
            vector.value,
          ]),
        ),
        resultTemplate: {
          id: character.resultTemplate!.id,
          characterId: character.id,
          locale: character.resultTemplate!.locale,
          headline: character.resultTemplate!.headline,
          tagline: character.resultTemplate!.tagline,
          keywords: [...character.resultTemplate!.keywords] as [string, string, string, string],
          whyLines: [...character.resultTemplate!.whyLines] as [string, string, string],
          freeSummary: character.resultTemplate!.freeSummary,
          deepReportPreview: character.resultTemplate!.deepReportPreview,
          shareLine: character.resultTemplate!.shareLine,
        },
      })),
      commercial: {
        freeResultEnabled: graph.commercial.freeResultEnabled,
        deepReportEnabled: graph.commercial.deepReportEnabled,
        displayPrice: graph.commercial.displayPrice,
        currency: graph.commercial.currency,
        paywallTitle: graph.commercial.paywallTitle,
        paywallDescription: graph.commercial.paywallDescription,
      },
      assets: snapshot.assets
        .filter((asset) => referencedAssetIds.has(asset.id))
        .map((asset) => ({
          id: asset.id,
          stableKey: asset.stableKey,
          kind: asset.kind,
          url: asset.url,
          alt: asset.alt,
          width: asset.width,
          height: asset.height,
          usage: asset.usage,
          ...(asset.sourceMetadata ? { sourceMetadata: asset.sourceMetadata } : {}),
          provenance: {
            source: 'Studio asset metadata export',
            rights: 'Review provenance before external reuse',
            note: asset.usage,
          },
        })),
    };
    return withContentPackHash(packWithoutHash);
  }

  private async inspect(
    repositories: StudioRepositories,
    pack: ContentPack,
  ): Promise<Pick<ContentPackDryRunResult, 'outcome' | 'changes'>> {
    const sameRevision = await repositories.findContentPackImport(pack.packId, pack.packRevision);
    if (sameRevision) {
      if (sameRevision.contentHash !== pack.contentHash) {
        throw new StudioApplicationError(
          'IDEMPOTENCY_CONFLICT',
          '相同 Content Pack 版本已用于不同内容。',
        );
      }
      return { outcome: 'already_imported', changes: [] };
    }
    const latest = await repositories.findContentPackImport(pack.packId);
    if (latest && latest.packRevision >= pack.packRevision) {
      throw new StudioApplicationError('IDEMPOTENCY_CONFLICT', 'Content Pack 版本已过期。');
    }

    const snapshot = await repositories.readSnapshot();
    const reusableWorld = snapshot.worlds.find((world) => world.id === pack.world.id);
    if (
      pack.reuseWorldRevision &&
      (!reusableWorld ||
        reusableWorld.slug !== pack.world.slug ||
        reusableWorld.name !== pack.world.name ||
        reusableWorld.revision !== pack.reuseWorldRevision)
    ) {
      throw new StudioApplicationError(
        'EDIT_CONFLICT',
        '被复用的世界身份或草稿版本已改变，请重新 dry run。',
      );
    }
    const conflicts = [
      !pack.reuseWorldRevision &&
        snapshot.worlds.find(
          (world) => world.id === pack.world.id || world.slug === pack.world.slug,
        ) &&
        'World ID or slug already exists',
      snapshot.tests.find((test) => test.id === pack.test.id || test.slug === pack.test.slug) &&
        'Test ID or slug already exists',
      pack.assets.some((asset) =>
        snapshot.assets.some(
          (existing) => existing.id === asset.id || existing.stableKey === asset.stableKey,
        ),
      ) && 'Asset ID or stable key already exists',
      pack.characters.some((character) =>
        snapshot.characters.some(
          (existing) =>
            existing.id === character.id ||
            (existing.worldId === character.worldId && existing.stableKey === character.stableKey),
        ),
      ) && 'Character ID or world stable key already exists',
      pack.questions.some((question) =>
        snapshot.questions.some((existing) => existing.id === question.id),
      ) && 'Question ID already exists',
      pack.questions.some((question) =>
        question.options.some((option) =>
          snapshot.options.some((existing) => existing.id === option.id),
        ),
      ) && 'Option ID already exists',
      pack.localDimensions.some((dimension) =>
        snapshot.localDimensions.some((existing) => existing.id === dimension.id),
      ) && 'Local dimension ID already exists',
      pack.characters.some((character) =>
        snapshot.resultTemplates.some((existing) => existing.id === character.resultTemplate.id),
      ) && 'Result template ID already exists',
    ].filter((value): value is string => Boolean(value));
    if (conflicts.length > 0) {
      throw new StudioApplicationError('EDIT_CONFLICT', 'Content Pack 与现有草稿冲突。', {
        conflicts,
      });
    }
    return {
      outcome: 'ready',
      changes: [
        `${pack.reuseWorldRevision ? 'reuse unchanged' : 'create'} World ${pack.world.slug}`,
        `create Test ${pack.test.slug}`,
        `create ${pack.questions.length} Questions`,
        `create ${counts(pack).options} Options`,
        `create ${pack.characters.length} Characters and ResultTemplates`,
        'leave the imported Test as Draft',
      ],
    };
  }
}
