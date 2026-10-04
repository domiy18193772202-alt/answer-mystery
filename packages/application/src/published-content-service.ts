import type {
  PublishedContentDefinition,
  PublishedModelSnapshot,
  PublishedVersionBinding,
  StudioPersistence,
} from '@answer-mystery/domain/studio-authoring';
import {
  scoreAttempt,
  scoreTypedAttempt,
  type TypedAnswerInput,
  type EngineModel,
  type GlobalDimensionId,
  type ScoreResult,
} from '@answer-mystery/personality-engine';
import { StudioApplicationError } from './studio-errors';
import { StudioRepositoryError } from '@answer-mystery/domain/studio-authoring';

export interface PublishedRuntimeDefinition extends PublishedContentDefinition {
  readonly engineModel: EngineModel;
}

export interface PublishedCatalogEntry {
  readonly publicationId: string;
  readonly publicationVersion: number;
  readonly world: PublishedContentDefinition['testVersion']['snapshot']['world'];
  readonly test: PublishedContentDefinition['testVersion']['snapshot']['test'];
  readonly questionCount: number;
  readonly availability: 'available';
}

function assertPublicDefinition(definition: PublishedContentDefinition): void {
  const { publication, testVersion, modelVersion, resultTemplateVersion } = definition;
  if (
    publication.status !== 'published' ||
    !Number.isSafeInteger(publication.versionNumber) ||
    publication.versionNumber < 1 ||
    publication.testVersionId !== testVersion.id ||
    publication.modelVersionId !== modelVersion.id ||
    publication.resultTemplateVersionId !== resultTemplateVersion.id ||
    [testVersion, modelVersion, resultTemplateVersion].some(
      (version) => version.testId !== publication.testId || version.snapshot.schemaVersion !== 1,
    ) ||
    testVersion.snapshot.test.id !== publication.testId ||
    testVersion.snapshot.test.worldId !== testVersion.snapshot.world.id ||
    !testVersion.snapshot.test.slug ||
    !testVersion.snapshot.world.slug ||
    !testVersion.snapshot.test.name ||
    !testVersion.snapshot.world.name ||
    !Array.isArray(testVersion.snapshot.questions) ||
    testVersion.snapshot.questions.length === 0 ||
    !Array.isArray(modelVersion.snapshot.characters) ||
    modelVersion.snapshot.characters.length === 0 ||
    !Array.isArray(resultTemplateVersion.snapshot.templates) ||
    resultTemplateVersion.snapshot.templates.length === 0
  )
    throw new StudioRepositoryError('UNAVAILABLE', 'Public publication admission rejected');
}

export function engineModelFromPublished(definition: PublishedContentDefinition): EngineModel {
  const testSnapshot = definition.testVersion.snapshot;
  const modelSnapshot: PublishedModelSnapshot = definition.modelVersion.snapshot;
  const weightByOption = new Map<string, { dimensionId: string; effect: number }[]>();
  for (const weight of modelSnapshot.optionWeights) {
    const values = weightByOption.get(weight.optionId) ?? [];
    values.push({ dimensionId: weight.dimensionId, effect: weight.weight });
    weightByOption.set(weight.optionId, values);
  }
  return {
    modelVersion: definition.modelVersion.id,
    test: {
      testId: testSnapshot.test.id,
      testVersion: definition.testVersion.id,
      localDimensions: modelSnapshot.localDimensions.map((dimension) => ({
        id: dimension.stableKey,
        label: dimension.label,
      })),
      dimensionWeights: modelSnapshot.dimensionWeights,
      questions: testSnapshot.questions.map((question) => ({
        questionId: question.id,
        required: question.required,
        questionWeight: question.questionWeight,
        options: question.options.map((option) => ({
          optionId: option.id,
          weights: weightByOption.get(option.id) ?? [],
        })),
      })),
    },
    characters: modelSnapshot.characters.map((character) => ({
      characterId: character.id,
      modelVersion: definition.modelVersion.id,
      globalVector: character.globalVector as Readonly<Record<GlobalDimensionId, number>>,
      localVector: character.localVector,
    })),
  };
}

export class PublishedContentService {
  constructor(private readonly persistence: StudioPersistence) {}

  async find(
    testSlug: string,
    versionNumber?: number,
  ): Promise<PublishedRuntimeDefinition | undefined> {
    const definition = await this.persistence.findPublishedBySlug(testSlug, versionNumber);
    if (definition) assertPublicDefinition(definition);
    return definition
      ? { ...definition, engineModel: engineModelFromPublished(definition) }
      : undefined;
  }

  async findByBinding(
    binding: PublishedVersionBinding,
  ): Promise<PublishedRuntimeDefinition | undefined> {
    const definition = await this.persistence.findPublishedByBinding(binding);
    if (definition) assertPublicDefinition(definition);
    return definition
      ? { ...definition, engineModel: engineModelFromPublished(definition) }
      : undefined;
  }

  async listCurrent(): Promise<readonly PublishedRuntimeDefinition[]> {
    return (await this.persistence.listCurrentPublished()).map((definition) => {
      assertPublicDefinition(definition);
      return {
        ...definition,
        engineModel: engineModelFromPublished(definition),
      };
    });
  }

  async catalog(): Promise<readonly PublishedCatalogEntry[]> {
    const definitions = await this.persistence.listCurrentPublished();
    definitions.forEach(assertPublicDefinition);
    return definitions
      .map((definition) => ({
        publicationId: definition.publication.id,
        publicationVersion: definition.publication.versionNumber,
        world: definition.testVersion.snapshot.world,
        test: definition.testVersion.snapshot.test,
        questionCount: definition.testVersion.snapshot.questions.length,
        availability: 'available' as const,
      }))
      .sort((left, right) => left.world.name.localeCompare(right.world.name, 'zh-CN'));
  }

  async score(
    testSlug: string,
    answers: readonly TypedAnswerInput[],
    versionNumber?: number,
  ): Promise<ScoreResult> {
    const definition = await this.find(testSlug, versionNumber);
    if (!definition) throw new StudioApplicationError('NOT_FOUND', '找不到已发布测试。');
    if (definition.testVersion.snapshot.test.experience)
      return scoreTypedAttempt(
        definition.engineModel,
        definition.testVersion.snapshot.questions.map((q) => ({
          questionId: q.id,
          type: q.type,
          presentation: q.presentation,
        })),
        answers,
      ).score;
    return scoreAttempt({
      model: definition.engineModel,
      answers,
      testVersion: definition.engineModel.test.testVersion,
      modelVersion: definition.engineModel.modelVersion,
    });
  }
}
