import {
  ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS,
  type TestAuthoringGraph,
  type StudioAuthoringSnapshot,
} from '@answer-mystery/domain';
import type { EngineModel, GlobalDimensionId } from '@answer-mystery/personality-engine';

export function testGraphFromSnapshot(
  snapshot: StudioAuthoringSnapshot,
  testId: string,
): TestAuthoringGraph | undefined {
  const test = snapshot.tests.find((candidate) => candidate.id === testId);
  if (!test) return undefined;
  const world = snapshot.worlds.find((candidate) => candidate.id === test.worldId);
  if (!world) return undefined;
  const questionIds = new Set(
    snapshot.questions
      .filter((question) => question.testId === testId)
      .map((question) => question.id),
  );
  const characterLinks = snapshot.testCharacters
    .filter((link) => link.testId === testId)
    .sort((left, right) => left.sortOrder - right.sortOrder);
  const linkedCharacterIds = new Set(characterLinks.map((link) => link.characterId));
  const localDimensionIds = new Set(
    snapshot.localDimensions
      .filter((dimension) => dimension.testId === testId)
      .map((dimension) => dimension.id),
  );
  const integrityIssues: TestAuthoringGraph['integrityIssues'][number][] = [];

  for (const link of characterLinks) {
    const character = snapshot.characters.find((candidate) => candidate.id === link.characterId);
    if (!character) {
      integrityIssues.push({
        code: 'MISSING_LINKED_CHARACTER',
        path: `testCharacters.${link.characterId}`,
        message: `测试关联的角色 ${link.characterId} 不存在。`,
      });
    } else if (character.worldId !== test.worldId) {
      integrityIssues.push({
        code: 'CROSS_WORLD_CHARACTER',
        path: `testCharacters.${link.characterId}`,
        message: `角色 ${character.name} 与测试不属于同一世界。`,
      });
    }
  }
  for (const vector of snapshot.localCharacterVectors.filter(
    (candidate) => candidate.testId === testId,
  )) {
    if (!linkedCharacterIds.has(vector.characterId)) {
      integrityIssues.push({
        code: 'UNLINKED_LOCAL_CHARACTER_VECTOR',
        path: `localCharacterVectors.${vector.characterId}.${vector.dimensionId}`,
        message: `局部角色向量引用了未关联到测试的角色 ${vector.characterId}。`,
      });
    }
    if (!localDimensionIds.has(vector.dimensionId)) {
      integrityIssues.push({
        code: 'CROSS_TEST_LOCAL_DIMENSION',
        path: `localCharacterVectors.${vector.characterId}.${vector.dimensionId}`,
        message: `局部角色向量引用了不属于该测试的维度 ${vector.dimensionId}。`,
      });
    }
    const character = snapshot.characters.find((candidate) => candidate.id === vector.characterId);
    if (character && character.worldId !== test.worldId) {
      integrityIssues.push({
        code: 'CROSS_WORLD_LOCAL_CHARACTER_VECTOR',
        path: `localCharacterVectors.${vector.characterId}.${vector.dimensionId}`,
        message: `局部角色向量的角色 ${character.name} 与测试不属于同一世界。`,
      });
    }
  }

  return {
    world,
    test,
    assets: snapshot.assets,
    questions: snapshot.questions
      .filter((question) => question.testId === testId)
      .sort((left, right) => left.sortOrder - right.sortOrder)
      .map((question) => ({
        ...question,
        options: snapshot.options
          .filter((option) => option.questionId === question.id)
          .sort((left, right) => left.sortOrder - right.sortOrder),
      })),
    globalDimensions: [...snapshot.globalDimensions].sort(
      (left, right) => left.sortOrder - right.sortOrder,
    ),
    localDimensions: snapshot.localDimensions
      .filter((dimension) => dimension.testId === testId)
      .sort((left, right) => left.sortOrder - right.sortOrder),
    optionWeights: snapshot.optionWeights.filter((weight) =>
      questionIds.has(
        snapshot.options.find((option) => option.id === weight.optionId)?.questionId ?? '',
      ),
    ),
    dimensionWeights: snapshot.testDimensionWeights.filter((weight) => weight.testId === testId),
    characters: characterLinks
      .map((link) => {
        const character = snapshot.characters.find(
          (candidate) => candidate.id === link.characterId,
        );
        if (!character) return undefined;
        return {
          ...character,
          sortOrder: link.sortOrder,
          vectors: snapshot.characterVectors.filter(
            (vector) => vector.characterId === character.id,
          ),
          localVectors: snapshot.localCharacterVectors.filter(
            (vector) => vector.characterId === character.id && vector.testId === testId,
          ),
          resultTemplate:
            snapshot.resultTemplates.find(
              (template) =>
                template.characterId === character.id && template.locale === test.locale,
            ) ?? null,
        };
      })
      .filter((character): character is NonNullable<typeof character> => character !== undefined),
    commercial:
      snapshot.commercialConfigs.find((configuration) => configuration.testId === testId) ?? null,
    integrityIssues,
  };
}

export function engineModelFromGraph(graph: TestAuthoringGraph): EngineModel {
  const localStableKeyById = new Map(
    graph.localDimensions.map((dimension) => [dimension.id, dimension.stableKey]),
  );
  const dimensionKey = (id: string): string => localStableKeyById.get(id) ?? id;
  const weightByOption = new Map<string, { dimensionId: string; effect: number }[]>();
  for (const weight of graph.optionWeights) {
    const values = weightByOption.get(weight.optionId) ?? [];
    values.push({ dimensionId: dimensionKey(weight.dimensionId), effect: weight.weight });
    weightByOption.set(weight.optionId, values);
  }

  return {
    modelVersion: `draft-${graph.test.revision}-${graph.test.algorithmVersion}`,
    test: {
      testId: graph.test.id,
      testVersion: `draft-${graph.test.revision}`,
      localDimensions: graph.localDimensions.map((dimension) => ({
        id: dimension.stableKey,
        label: dimension.label,
      })),
      dimensionWeights: Object.fromEntries(
        graph.dimensionWeights.map((dimension) => [
          dimensionKey(dimension.dimensionId),
          dimension.weight,
        ]),
      ),
      questions: graph.questions.map((question) => ({
        questionId: question.id,
        required: question.required,
        questionWeight: question.questionWeight,
        options: question.options.map((option) => ({
          optionId: option.id,
          weights: (weightByOption.get(option.id) ?? []).sort((left, right) =>
            left.dimensionId.localeCompare(right.dimensionId),
          ),
        })),
      })),
    },
    characters: graph.characters.map((character) => ({
      characterId: character.id,
      modelVersion: `draft-${graph.test.revision}-${graph.test.algorithmVersion}`,
      globalVector: Object.fromEntries(
        ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS.map((dimensionId) => [
          dimensionId,
          character.vectors.find((vector) => vector.dimensionId === dimensionId)?.value ?? 0,
        ]),
      ) as Readonly<Record<GlobalDimensionId, number>>,
      localVector: Object.fromEntries(
        character.localVectors.map((vector) => [dimensionKey(vector.dimensionId), vector.value]),
      ),
    })),
  };
}
