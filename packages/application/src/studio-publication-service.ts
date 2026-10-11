import { authorizeStudio } from './studio-permission';
import {
  ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS,
  sanitizeAuditText,
  sanitizeAuditValue,
  type AuditLogRecord,
  type PublicationRecord,
  type PublicationValidationReport,
  type PublishedModelSnapshot,
  type PublishedResultTemplateSnapshot,
  type PublishedTestSnapshot,
  type StudioActor,
  type StudioPersistence,
  type TestAuthoringGraph,
} from '@answer-mystery/domain';
import { StudioRepositoryError } from '@answer-mystery/domain/studio-authoring';
import { testGraphFromSnapshot } from './studio-graph';
import { StudioApplicationError } from './studio-errors';
import { validateStudioGraph } from './studio-validation';

export type PublicationFailureCheckpoint =
  | 'afterTestVersion'
  | 'afterModelVersion'
  | 'afterResultTemplateVersion'
  | 'beforePublication'
  | 'beforePointerUpdate';

export interface PublishTestInput {
  readonly testId: string;
  readonly expectedRevision: number;
  readonly idempotencyKey: string;
  readonly notes: string;
  readonly status: 'internal' | 'published';
  /** Prepare immutable published versions without making them current. */
  readonly deferActivation?: boolean;
  readonly failureCheckpoint?: PublicationFailureCheckpoint;
}

export interface PublishTestResult {
  readonly publication: PublicationRecord;
  readonly validation: PublicationValidationReport;
  readonly outcome: 'published' | 'already_published';
}

export interface StudioPublicationDependencies {
  readonly persistence: StudioPersistence;
  readonly now?: () => string;
  readonly createId?: () => string;
}

function failAt(
  actual: PublicationFailureCheckpoint | undefined,
  expected: PublicationFailureCheckpoint,
) {
  if (actual === expected) throw new Error(`INJECTED_PUBLICATION_FAILURE:${expected}`);
}

function fingerprintPart(value: string): string {
  return `${new TextEncoder().encode(value).byteLength}:${value}`;
}

export function publicationRequestFingerprint(
  input: Pick<
    PublishTestInput,
    'testId' | 'expectedRevision' | 'status' | 'notes' | 'deferActivation'
  >,
): string {
  const parts = [input.testId, String(input.expectedRevision), input.status, input.notes];
  // Preserve the accepted fingerprint for ordinary Studio publication requests.
  if (input.deferActivation) parts.push('DEFER_ACTIVATION');
  return parts.map(fingerprintPart).join('|');
}

export function publishedSnapshots(graph: TestAuthoringGraph): {
  readonly test: PublishedTestSnapshot;
  readonly model: PublishedModelSnapshot;
  readonly result: PublishedResultTemplateSnapshot;
} {
  const localStableKeyById = new Map(
    graph.localDimensions.map((dimension) => [dimension.id, dimension.stableKey]),
  );
  const dimensionKey = (id: string): string => localStableKeyById.get(id) ?? id;
  const assetUrl = (id: string | null): string | null =>
    graph.test.experience ? (graph.assets?.find((asset) => asset.id === id)?.url ?? id) : id;

  return {
    test: {
      schemaVersion: 1,
      world: {
        id: graph.world.id,
        slug: graph.world.slug,
        name: graph.world.name,
        shortDescription: graph.test.experience
          ? graph.test.subtitle
          : graph.world.shortDescription,
        longDescription: graph.test.experience
          ? graph.test.description
          : graph.world.longDescription,
        themeKey: graph.world.themeKey,
        coverAsset: assetUrl(
          graph.test.experience ? graph.test.coverAsset : graph.world.coverAsset,
        ),
        heroAsset: assetUrl(graph.test.experience ? graph.test.heroAsset : graph.world.heroAsset),
      },
      test: {
        id: graph.test.id,
        worldId: graph.test.worldId,
        slug: graph.test.slug,
        name: graph.test.name,
        subtitle: graph.test.subtitle,
        description: graph.test.description,
        testType: graph.test.testType,
        estimatedMinutes: graph.test.estimatedMinutes,
        coverAsset: assetUrl(graph.test.coverAsset),
        heroAsset: assetUrl(graph.test.heroAsset),
        locale: graph.test.locale,
        ...(graph.test.experience ? { experience: graph.test.experience } : {}),
      },
      questions: graph.questions.map((question) => ({
        id: question.id,
        stableKey: question.stableKey,
        sortOrder: question.sortOrder,
        type: question.type,
        prompt: question.prompt,
        context: question.context,
        helperText: question.helperText,
        required: question.required,
        questionWeight: question.questionWeight,
        ...(question.presentation ? { presentation: question.presentation } : {}),
        options: question.options.map((option) => ({
          id: option.id,
          stableKey: option.stableKey,
          sortOrder: option.sortOrder,
          label: option.label,
          description: option.description,
          asset: assetUrl(option.asset),
        })),
      })),
    },
    model: {
      schemaVersion: 1,
      algorithmVersion: graph.test.algorithmVersion,
      dimensionWeights: Object.fromEntries(
        graph.dimensionWeights.map((dimension) => [
          dimensionKey(dimension.dimensionId),
          dimension.weight,
        ]),
      ),
      globalDimensions: graph.globalDimensions,
      localDimensions: graph.localDimensions.map((dimension) => ({
        id: dimension.id,
        stableKey: dimension.stableKey,
        label: dimension.label,
        lowLabel: dimension.lowLabel,
        highLabel: dimension.highLabel,
        modelWeight: dimension.modelWeight,
        sortOrder: dimension.sortOrder,
      })),
      optionWeights: graph.optionWeights.map((weight) => ({
        optionId: weight.optionId,
        dimensionId: dimensionKey(weight.dimensionId),
        weight: weight.weight,
      })),
      characters: graph.characters.map((character) => ({
        id: character.id,
        stableKey: character.stableKey,
        name: character.name,
        shortTitle: character.shortTitle,
        summary: character.summary,
        keywords: character.keywords,
        freeExplanation: character.freeExplanation,
        portraitAsset: assetUrl(character.portraitAsset),
        shareAsset: assetUrl(character.shareAsset),
        ...(character.profile ? { profile: character.profile } : {}),
        sortOrder: character.sortOrder,
        globalVector: Object.fromEntries(
          ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS.map((dimensionId) => [
            dimensionId,
            character.vectors.find((vector) => vector.dimensionId === dimensionId)?.value ?? 0,
          ]),
        ) as PublishedModelSnapshot['characters'][number]['globalVector'],
        localVector: Object.fromEntries(
          character.localVectors.map((vector) => [dimensionKey(vector.dimensionId), vector.value]),
        ),
      })),
    },
    result: {
      schemaVersion: 1,
      templates: graph.characters.map((character) => {
        const template = character.resultTemplate;
        if (!template)
          throw new StudioApplicationError('VALIDATION_FAILED', `${character.name} 缺少结果模板。`);
        return {
          id: template.id,
          characterId: template.characterId,
          locale: template.locale,
          headline: template.headline,
          tagline: template.tagline,
          keywords: template.keywords,
          whyLines: template.whyLines,
          freeSummary: template.freeSummary,
          deepReportPreview: template.deepReportPreview,
          shareLine: template.shareLine,
        };
      }),
      commercial: (() => {
        if (!graph.commercial)
          throw new StudioApplicationError('VALIDATION_FAILED', '测试缺少商业展示配置。');
        return {
          freeResultEnabled: graph.commercial.freeResultEnabled,
          deepReportEnabled: graph.commercial.deepReportEnabled,
          displayPrice: graph.commercial.displayPrice,
          currency: graph.commercial.currency,
          paywallTitle: graph.commercial.paywallTitle,
          paywallDescription: graph.commercial.paywallDescription,
        };
      })(),
    },
  };
}

export class StudioPublicationService {
  private readonly now: () => string;
  private readonly createId: () => string;

  constructor(private readonly dependencies: StudioPublicationDependencies) {
    this.now = dependencies.now ?? (() => new Date().toISOString());
    this.createId = dependencies.createId ?? (() => crypto.randomUUID());
  }

  async validate(testId: string): Promise<PublicationValidationReport> {
    const graph = testGraphFromSnapshot(await this.dependencies.persistence.readSnapshot(), testId);
    if (!graph) throw new StudioApplicationError('NOT_FOUND', '找不到这个测试。');
    return validateStudioGraph(graph);
  }

  async publish(actor: StudioActor, input: PublishTestInput): Promise<PublishTestResult> {
    try {
      return await this.dependencies.persistence.unitOfWork.run(async (repositories) => {
        await authorizeStudio(repositories, actor, {
          resource: 'PUBLICATION',
          action: 'PUBLISH',
          scope: 'ALL',
        });
        await repositories.lockPublicationSequence(input.testId);
        const requestFingerprint = publicationRequestFingerprint(input);
        const prior = await repositories.findPublicationByIdempotency(
          input.testId,
          input.idempotencyKey,
        );
        if (prior) {
          if (prior.requestFingerprint !== requestFingerprint) {
            throw new StudioApplicationError(
              'IDEMPOTENCY_CONFLICT',
              '这个发布幂等键已用于不同的发布请求，请生成新键后重试。',
            );
          }
          const graph = testGraphFromSnapshot(await repositories.readSnapshot(), input.testId);
          if (!graph) throw new StudioApplicationError('NOT_FOUND', '找不到这个测试。');
          return {
            publication: prior,
            validation: validateStudioGraph(graph),
            outcome: 'already_published',
          };
        }

        const locked = await repositories.lockTest(input.testId);
        if (!locked) throw new StudioApplicationError('NOT_FOUND', '找不到这个测试。');
        if (locked.revision !== input.expectedRevision) {
          throw new StudioApplicationError(
            'EDIT_CONFLICT',
            '草稿已被其他编辑更新，请刷新后再发布。',
            { expectedRevision: input.expectedRevision, actualRevision: locked.revision },
          );
        }
        const graph = testGraphFromSnapshot(await repositories.readSnapshot(), input.testId);
        if (!graph) throw new StudioApplicationError('NOT_FOUND', '找不到这个测试。');
        const validation = validateStudioGraph(graph);
        if (!validation.valid) {
          throw new StudioApplicationError(
            'VALIDATION_FAILED',
            `发布前仍有 ${validation.blockers.length} 项必须修正。`,
            validation,
          );
        }

        const versionNumber = await repositories.nextPublicationNumber(input.testId);
        const now = this.now();
        const snapshots = publishedSnapshots(graph);
        const testVersion = await repositories.createTestVersion({
          id: `${input.testId}:test:v${versionNumber}`,
          testId: input.testId,
          versionNumber,
          sourceDraftRevision: locked.revision,
          snapshot: snapshots.test,
          createdAt: now,
        });
        failAt(input.failureCheckpoint, 'afterTestVersion');
        const modelVersion = await repositories.createModelVersion({
          id: `${input.testId}:model:v${versionNumber}`,
          testId: input.testId,
          versionNumber,
          sourceDraftRevision: locked.revision,
          snapshot: snapshots.model,
          createdAt: now,
        });
        failAt(input.failureCheckpoint, 'afterModelVersion');
        const resultVersion = await repositories.createResultTemplateVersion({
          id: `${input.testId}:result:v${versionNumber}`,
          testId: input.testId,
          versionNumber,
          sourceDraftRevision: locked.revision,
          snapshot: snapshots.result,
          createdAt: now,
        });
        failAt(input.failureCheckpoint, 'afterResultTemplateVersion');
        failAt(input.failureCheckpoint, 'beforePublication');
        const publication = await repositories.createPublication({
          id: `${input.testId}:publication:v${versionNumber}`,
          testId: input.testId,
          versionNumber,
          testVersionId: testVersion.id,
          modelVersionId: modelVersion.id,
          resultTemplateVersionId: resultVersion.id,
          status: input.status,
          notes: input.notes,
          idempotencyKey: input.idempotencyKey,
          requestFingerprint,
          publishedAt: now,
          publishedBy: actor.id,
        });
        failAt(input.failureCheckpoint, 'beforePointerUpdate');
        if (input.status === 'published' && !input.deferActivation) {
          await repositories.setCurrentPublication({
            testId: input.testId,
            publicationId: publication.id,
            updatedAt: now,
          });
        }
        const updated = await repositories.updateTest(
          {
            ...locked,
            status: input.deferActivation ? 'internal' : input.status,
            updatedAt: now,
            revision: locked.revision + 1,
          },
          locked.revision,
        );
        if (!updated) throw new StudioApplicationError('EDIT_CONFLICT', '发布时草稿版本发生冲突。');
        await repositories.appendAudit({
          id: this.createId(),
          actorId: actor.id,
          roleSnapshot: actor.role,
          requestId: actor.requestId ?? crypto.randomUUID(),
          action: 'PUBLISH_TEST',
          entityType: 'Test',
          entityId: input.testId,
          before: sanitizeAuditValue({ revision: locked.revision, status: locked.status }),
          after: sanitizeAuditValue({ revision: updated.revision, publication }),
          reason: sanitizeAuditText(input.notes || 'Publish validated Studio draft.'),
          createdAt: now,
        });
        return { publication, validation, outcome: 'published' };
      });
    } catch (error) {
      if (error instanceof StudioApplicationError) throw error;
      if (error instanceof StudioRepositoryError) {
        throw new StudioApplicationError(
          error.code === 'CONFLICT' ? 'EDIT_CONFLICT' : 'PERSISTENCE_UNAVAILABLE',
          error.code === 'CONFLICT'
            ? '发布请求与另一项修改冲突，请刷新后重试。'
            : '发布服务暂时不可用，请稍后重试。',
        );
      }
      throw error;
    }
  }

  /** Activate an unchanged, previously prepared immutable publication. */
  async activatePrepared(
    actor: StudioActor,
    input: {
      testId: string;
      publicationId: string;
      idempotencyKey: string;
      expectedRevision: number;
      reason: string;
    },
  ): Promise<void> {
    await this.dependencies.persistence.unitOfWork.run(async (repositories) => {
      await authorizeStudio(repositories, actor, {
        resource: 'PUBLICATION',
        action: 'PUBLISH',
        scope: 'ALL',
      });
      await repositories.lockPublicationSequence(input.testId);
      const locked = await repositories.lockTest(input.testId);
      if (!locked || locked.revision !== input.expectedRevision || locked.status !== 'internal')
        throw new StudioApplicationError('EDIT_CONFLICT', '待激活测试的状态或草稿版本已改变。');
      const publication = await repositories.findPublicationByIdempotency(
        input.testId,
        input.idempotencyKey,
      );
      const snapshot = await repositories.readSnapshot();
      const versions = [
        snapshot.testVersions.find((version) => version.id === publication?.testVersionId),
        snapshot.modelVersions.find((version) => version.id === publication?.modelVersionId),
        snapshot.resultTemplateVersions.find(
          (version) => version.id === publication?.resultTemplateVersionId,
        ),
      ];
      if (
        !publication ||
        publication.id !== input.publicationId ||
        publication.status !== 'published' ||
        !publication.requestFingerprint?.endsWith(fingerprintPart('DEFER_ACTIVATION')) ||
        versions.some(
          (version) =>
            !version ||
            version.testId !== input.testId ||
            version.sourceDraftRevision !== locked.revision - 1,
        ) ||
        snapshot.currentPublications.some((pointer) => pointer.testId === input.testId)
      )
        throw new StudioApplicationError(
          'EDIT_CONFLICT',
          '待激活 publication 或当前指针不符合准备合同。',
        );
      const now = this.now();
      await repositories.setCurrentPublication({
        testId: input.testId,
        publicationId: publication.id,
        updatedAt: now,
      });
      const updated = await repositories.updateTest(
        { ...locked, status: 'published', revision: locked.revision + 1, updatedAt: now },
        locked.revision,
      );
      if (!updated) throw new StudioApplicationError('EDIT_CONFLICT', '激活时草稿版本发生冲突。');
      await repositories.appendAudit({
        id: this.createId(),
        actorId: actor.id,
        roleSnapshot: actor.role,
        requestId: actor.requestId ?? crypto.randomUUID(),
        action: 'PUBLISH_TEST',
        entityType: 'Test',
        entityId: input.testId,
        before: sanitizeAuditValue({ revision: locked.revision, currentPublication: null }),
        after: sanitizeAuditValue({
          revision: updated.revision,
          publicationId: publication.id,
          phase: 'ACTIVATE_PREPARED',
        }),
        reason: sanitizeAuditText(input.reason),
        createdAt: now,
      });
    });
  }

  async offline(
    actor: StudioActor,
    input: { testId: string; expectedRevision: number; reason: string },
  ): Promise<void> {
    await this.dependencies.persistence.unitOfWork.run(async (repositories) => {
      await authorizeStudio(repositories, actor, {
        resource: 'PUBLICATION',
        action: 'OFFLINE',
        scope: 'ALL',
      });
      await repositories.lockPublicationSequence(input.testId);
      const locked = await repositories.lockTest(input.testId);
      if (!locked) throw new StudioApplicationError('NOT_FOUND', '找不到这个测试。');
      if (locked.revision !== input.expectedRevision) {
        throw new StudioApplicationError('EDIT_CONFLICT', '测试已被其他编辑更新，请刷新后重试。');
      }
      const now = this.now();
      await repositories.clearCurrentPublication(input.testId);
      const updated = await repositories.updateTest(
        { ...locked, status: 'offline', updatedAt: now, revision: locked.revision + 1 },
        locked.revision,
      );
      if (!updated) throw new StudioApplicationError('EDIT_CONFLICT', '下线时草稿版本发生冲突。');
      await repositories.appendAudit({
        id: this.createId(),
        actorId: actor.id,
        roleSnapshot: actor.role,
        requestId: actor.requestId ?? crypto.randomUUID(),
        action: 'OFFLINE_TEST',
        entityType: 'Test',
        entityId: input.testId,
        before: sanitizeAuditValue(locked),
        after: sanitizeAuditValue(updated),
        reason: sanitizeAuditText(input.reason),
        createdAt: now,
      } satisfies AuditLogRecord);
    });
  }
}
