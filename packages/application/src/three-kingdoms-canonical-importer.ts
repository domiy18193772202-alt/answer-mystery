import { authorizeStudio } from './studio-permission';
import { createHash } from 'node:crypto';
import {
  ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS,
  THREE_KINGDOMS_V1_CANDIDATE,
  type CanonicalImportRecord,
  type GlobalDimensionDefinition,
  type StudioActor,
  type StudioPersistence,
} from '@answer-mystery/domain';

const SOURCE_PROVENANCE = 'packages/domain/src/three-kingdoms/v1.ts#THREE_KINGDOMS_V1_CANDIDATE';

const GLOBAL_LABELS: Readonly<
  Record<
    (typeof ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS)[number],
    readonly [label: string, lowLabel: string, highLabel: string]
  >
> = {
  socialEnergy: ['社交能量', '内敛', '外放'],
  exploration: ['探索倾向', '守成', '探索'],
  decisionWarmth: ['决策温度', '理性', '温情'],
  structure: ['结构偏好', '灵活', '秩序'],
  risk: ['风险偏好', '审慎', '冒险'],
  dominance: ['主导倾向', '协同', '主导'],
  principle: ['原则强度', '变通', '守则'],
  stress: ['压力稳定', '易受扰动', '稳定'],
};

export const STUDIO_GLOBAL_DIMENSIONS: readonly GlobalDimensionDefinition[] =
  ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS.map((id, sortOrder) => ({
    id,
    label: GLOBAL_LABELS[id][0],
    lowLabel: GLOBAL_LABELS[id][1],
    highLabel: GLOBAL_LABELS[id][2],
    sortOrder,
    readOnly: true,
  }));

export const THREE_KINGDOMS_CANONICAL_SOURCE_HASH = createHash('sha256')
  .update(JSON.stringify(THREE_KINGDOMS_V1_CANDIDATE))
  .digest('hex');

export interface CanonicalImportResult {
  readonly outcome: 'imported' | 'already_imported';
  readonly record: CanonicalImportRecord;
  readonly questionCount: number;
  readonly optionCount: number;
  readonly characterCount: number;
}

export interface CanonicalImporterDependencies {
  readonly persistence: StudioPersistence;
  readonly now?: () => string;
  readonly createId?: () => string;
}

export class ThreeKingdomsCanonicalImporter {
  private readonly now: () => string;
  private readonly createId: () => string;

  constructor(private readonly dependencies: CanonicalImporterDependencies) {
    this.now = dependencies.now ?? (() => new Date().toISOString());
    this.createId = dependencies.createId ?? (() => crypto.randomUUID());
  }

  async import(actor: StudioActor): Promise<CanonicalImportResult> {
    const source = THREE_KINGDOMS_V1_CANDIDATE;
    const existing = await this.dependencies.persistence.findCanonicalImport(
      THREE_KINGDOMS_CANONICAL_SOURCE_HASH,
    );
    if (existing) return this.result('already_imported', existing);

    return this.dependencies.persistence.unitOfWork.run(async (repositories) => {
      await authorizeStudio(repositories, actor, {
        resource: 'TEST',
        action: 'UPDATE',
        scope: 'ALL',
      });
      const concurrentExisting = await repositories.findCanonicalImport(
        THREE_KINGDOMS_CANONICAL_SOURCE_HASH,
      );
      if (concurrentExisting) return this.result('already_imported', concurrentExisting);

      const now = this.now();
      const worldId = source.versions.worldId;
      const testId = source.versions.testId;
      const coverAssetId = 'gate-1b-world-three-kingdoms-threshold';
      const portraitAssetId = 'gate-1b-zhuge-liang-luminous-relief';

      await repositories.upsertGlobalDimensions(STUDIO_GLOBAL_DIMENSIONS);
      await repositories.createAsset({
        id: coverAssetId,
        stableKey: coverAssetId,
        kind: 'image',
        url: '/assets/gate-1b/world-three-kingdoms-threshold.png',
        alt: '三国门庭与远山的正式世界视觉',
        width: 1600,
        height: 1000,
        usage: 'world cover and neutral character fallback',
        createdAt: now,
        updatedAt: now,
        revision: 1,
      });
      await repositories.createAsset({
        id: portraitAssetId,
        stableKey: portraitAssetId,
        kind: 'image',
        url: '/assets/gate-1b/zhuge-liang-luminous-relief.png',
        alt: '诸葛亮边光层叠半剪影',
        width: 1200,
        height: 1500,
        usage: 'approved Zhuge Liang result portrait',
        createdAt: now,
        updatedAt: now,
        revision: 1,
      });
      await repositories.createWorld({
        id: worldId,
        slug: worldId,
        name: source.world.displayName,
        shortDescription: source.world.description,
        longDescription: `${source.world.description}\n${source.world.entertainmentDisclaimer}`,
        status: 'active',
        themeKey: 'echo-threshold',
        coverAsset: coverAssetId,
        heroAsset: coverAssetId,
        sortOrder: 0,
        createdAt: now,
        updatedAt: now,
        revision: 1,
      });
      await repositories.createTest({
        id: testId,
        worldId,
        slug: 'three-kingdoms',
        name: source.test.displayName,
        subtitle: '十二次乱世抉择',
        description: source.test.introduction,
        testType: 'mainline',
        status: 'draft',
        estimatedMinutes: 4,
        coverAsset: coverAssetId,
        heroAsset: coverAssetId,
        locale: 'zh-CN',
        algorithmVersion: 'answer-mystery-weighted-rms-v1',
        createdAt: now,
        updatedAt: now,
        revision: 1,
      });

      const localDimensionIdByKey = new Map<string, string>();
      for (const [sortOrder, dimension] of source.test.localDimensions.entries()) {
        const id = `${testId}:dimension:${dimension.id}`;
        localDimensionIdByKey.set(dimension.id, id);
        const labels =
          dimension.id === 'strategyVsForce'
            ? { low: '武勇', high: '谋略' }
            : { low: '仁义', high: '功利' };
        await repositories.createLocalDimension({
          id,
          testId,
          stableKey: dimension.id,
          label: dimension.label,
          lowLabel: labels.low,
          highLabel: labels.high,
          modelWeight: source.test.dimensionWeights[dimension.id],
          sortOrder,
          createdAt: now,
          updatedAt: now,
          revision: 1,
        });
      }
      await repositories.upsertTestDimensionWeights(
        Object.entries(source.test.dimensionWeights).map(([dimensionId, weight]) => ({
          testId,
          dimensionId: localDimensionIdByKey.get(dimensionId) ?? dimensionId,
          weight,
          createdAt: now,
          updatedAt: now,
        })),
      );

      for (const [questionIndex, question] of source.test.questions.entries()) {
        await repositories.createQuestion({
          id: question.questionId,
          testId,
          stableKey: question.questionId,
          sortOrder: questionIndex,
          type: 'single-choice',
          prompt: question.prompt,
          context: question.scene,
          helperText: '',
          required: question.required,
          questionWeight: question.questionWeight,
          createdAt: now,
          updatedAt: now,
          revision: 1,
        });
        for (const [optionIndex, option] of question.options.entries()) {
          await repositories.createOption({
            id: option.optionId,
            questionId: question.questionId,
            stableKey: option.optionId,
            sortOrder: optionIndex,
            label: option.text,
            description: '',
            asset: null,
            createdAt: now,
            updatedAt: now,
            revision: 1,
          });
          await repositories.replaceOptionWeights(
            option.optionId,
            1,
            option.effects.map((effect) => ({
              optionId: option.optionId,
              dimensionId: localDimensionIdByKey.get(effect.dimensionId) ?? effect.dimensionId,
              weight: effect.effect,
              createdAt: now,
              updatedAt: now,
            })),
            now,
          );
        }
      }

      for (const [sortOrder, character] of source.characters.entries()) {
        await repositories.createCharacter({
          id: character.characterId,
          worldId,
          stableKey: character.characterId,
          name: character.displayName,
          shortTitle: character.basicResult.fourKeywords.join(' · '),
          summary: character.basicResult.oneLineResult,
          keywords: character.basicResult.fourKeywords,
          freeExplanation: Object.values(character.modelRationale).join('\n'),
          portraitAsset: character.characterId === 'zhuge-liang' ? portraitAssetId : coverAssetId,
          shareAsset: character.characterId === 'zhuge-liang' ? portraitAssetId : coverAssetId,
          status: 'active',
          createdAt: now,
          updatedAt: now,
          revision: 1,
        });
        await repositories.linkCharacterToTest({
          testId,
          characterId: character.characterId,
          sortOrder,
        });
        await repositories.replaceCharacterVectors(
          character.characterId,
          testId,
          1,
          Object.entries(character.globalVector).map(([dimensionId, value]) => ({
            characterId: character.characterId,
            dimensionId: dimensionId as keyof typeof character.globalVector,
            value,
            updatedAt: now,
          })),
          Object.entries(character.localVector).map(([dimensionId, value]) => ({
            characterId: character.characterId,
            testId,
            dimensionId: localDimensionIdByKey.get(dimensionId) ?? dimensionId,
            value,
            updatedAt: now,
          })),
          now,
        );
        await repositories.upsertResultTemplate(
          {
            id: `${testId}:result:${character.characterId}:zh-CN`,
            characterId: character.characterId,
            locale: 'zh-CN',
            headline: `你更接近${character.displayName}`,
            tagline: character.basicResult.oneLineResult,
            keywords: character.basicResult.fourKeywords,
            whyLines: character.basicResult.threeReasons,
            freeSummary: character.basicResult.oneLineResult,
            deepReportPreview: Object.values(character.modelRationale).join('\n'),
            shareLine: `我的三国身份更接近${character.displayName}。`,
            createdAt: now,
            updatedAt: now,
            revision: 1,
          },
          0,
        );
      }

      await repositories.upsertCommercialConfig(
        {
          testId,
          freeResultEnabled: true,
          deepReportEnabled: true,
          displayPrice: 990,
          currency: 'CNY',
          paywallTitle: '解锁深度角色报告',
          paywallDescription: '查看维度解读、关键选择与角色对照。当前仅为展示配置，不接入支付。',
          createdAt: now,
          updatedAt: now,
          revision: 1,
        },
        0,
      );

      const record = await repositories.createCanonicalImport({
        id: this.createId(),
        importer: 'ThreeKingdomsCanonicalImporter/v1',
        sourceHash: THREE_KINGDOMS_CANONICAL_SOURCE_HASH,
        provenance: SOURCE_PROVENANCE,
        worldId,
        testId,
        importedAt: now,
        importedBy: actor.id,
      });
      await repositories.appendAudit({
        id: this.createId(),
        actorId: actor.id,
        roleSnapshot: actor.role,
        requestId: actor.requestId ?? crypto.randomUUID(),
        action: 'IMPORT_CANONICAL',
        entityType: 'Test',
        entityId: testId,
        before: null,
        after: {
          sourceHash: THREE_KINGDOMS_CANONICAL_SOURCE_HASH,
          questionCount: source.test.questions.length,
          optionCount: source.test.questions.reduce(
            (sum, question) => sum + question.options.length,
            0,
          ),
          characterCount: source.characters.length,
        },
        reason: 'Bootstrap the locked Gate 3A canonical fixture into relational Studio authoring.',
        createdAt: now,
      });
      return this.result('imported', record);
    });
  }

  private result(
    outcome: CanonicalImportResult['outcome'],
    record: CanonicalImportRecord,
  ): CanonicalImportResult {
    return {
      outcome,
      record,
      questionCount: THREE_KINGDOMS_V1_CANDIDATE.test.questions.length,
      optionCount: THREE_KINGDOMS_V1_CANDIDATE.test.questions.reduce(
        (sum, question) => sum + question.options.length,
        0,
      ),
      characterCount: THREE_KINGDOMS_V1_CANDIDATE.characters.length,
    };
  }
}
