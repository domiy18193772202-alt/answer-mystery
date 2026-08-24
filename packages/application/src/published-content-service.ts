import type {
  PublishedContentDefinition,
  PublishedModelSnapshot,
  StudioPersistence,
} from '@answer-mystery/domain/studio-authoring';
import {
  scoreAttempt,
  type AnswerInput,
  type EngineModel,
  type GlobalDimensionId,
  type ScoreResult,
} from '@answer-mystery/personality-engine';
import { StudioApplicationError } from './studio-errors';

export interface PublishedRuntimeDefinition extends PublishedContentDefinition {
  readonly engineModel: EngineModel;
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
    return definition
      ? { ...definition, engineModel: engineModelFromPublished(definition) }
      : undefined;
  }

  async score(
    testSlug: string,
    answers: readonly AnswerInput[],
    versionNumber?: number,
  ): Promise<ScoreResult> {
    const definition = await this.find(testSlug, versionNumber);
    if (!definition) throw new StudioApplicationError('NOT_FOUND', '找不到已发布测试。');
    return scoreAttempt({
      model: definition.engineModel,
      answers,
      testVersion: definition.engineModel.test.testVersion,
      modelVersion: definition.engineModel.modelVersion,
    });
  }
}
