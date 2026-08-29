/** Offline authoring diagnostic. Every proposed answer must still pass the real Engine. */
import type { TestAuthoringGraph, TypedResponse } from '../../packages/domain/src';
import {
  scoreTypedAttempt,
  typedResponseOptionId,
  type TypedAnswerInput,
} from '../../packages/personality-engine/src';
import { engineModelFromGraph } from '../../packages/application/src/studio-graph';

function permutations(ids: readonly string[]): string[][] {
  return ids.length
    ? ids.flatMap((id) =>
        permutations(ids.filter((value) => value !== id)).map((rest) => [id, ...rest]),
      )
    : [[]];
}
function responses(q: TestAuthoringGraph['questions'][number]): TypedResponse[] {
  const ids = q.options.map((o) => o.id);
  if (q.type === 'ranking')
    return permutations(ids).map((optionIds) => ({ type: 'ranking', optionIds }));
  if (q.type === 'slider') {
    const { min, max, step } = q.presentation!.slider!;
    return Array.from({ length: Math.round((max - min) / step) + 1 }, (_, i) => ({
      type: 'slider',
      value: min + i * step,
    }));
  }
  if (q.type === 'allocation') {
    const { total, step } = q.presentation!.allocation!;
    const values: TypedResponse[] = [];
    const allocate = (index: number, remaining: number, allocations: Record<string, number>) => {
      if (index === ids.length - 1) {
        values.push({
          type: 'allocation',
          allocations: { ...allocations, [ids[index]]: remaining },
        });
        return;
      }
      for (let n = 0; n <= remaining; n += step)
        allocate(index + 1, remaining - n, { ...allocations, [ids[index]]: n });
    };
    allocate(0, total, {});
    return values;
  }
  return ids.map((optionId) => ({
    type: q.type as 'single-choice' | 'binary' | 'image-choice',
    optionId,
  }));
}
export function characterFeasibilityProblem(graph: TestAuthoringGraph, targets: readonly string[]) {
  const model = engineModelFromGraph(graph),
    configs = graph.questions.map((q) => ({
      questionId: q.id,
      type: q.type,
      presentation: q.presentation,
    }));
  const choices = graph.questions.map((q) =>
    responses(q).map((response) => ({
      questionId: q.id,
      optionId: 'optionId' in response ? response.optionId : typedResponseOptionId(q.id),
      response,
    })),
  );
  const base = choices.map((list) => list[0]);
  const score = (answers: readonly TypedAnswerInput[]) =>
    scoreTypedAttempt(model, configs, answers).score;
  const baseScore = score(base);
  const entries = baseScore.topMatches[0].dimensionContributions;
  const dimensions = entries.map((d) => d.dimensionId),
    weights = entries.map((d) => d.weight),
    total = weights.reduce((a, b) => a + b, 0);
  const baseVector = entries.map((d) => d.userValue);
  const variables = choices.flatMap((list, index) =>
    list.map((answer) => {
      const answers = [...base];
      answers[index] = answer;
      const result = score(answers).topMatches[0].dimensionContributions;
      return {
        group: index,
        answer,
        delta: dimensions.map(
          (id, i) => result.find((d) => d.dimensionId === id)!.userValue - baseVector[i],
        ),
      };
    }),
  );
  const vector = (id: string) =>
    baseScore.topMatches
      .find((c) => c.characterId === id)!
      .dimensionContributions.map((d) => d.characterValue);
  return {
    testId: graph.test.id,
    dimensions,
    baseVector,
    weights,
    variables,
    groups: choices.length,
    targets: targets.map((id) => {
      const target = vector(id);
      const constraints = baseScore.topMatches
        .filter((c) => c.characterId !== id)
        .map((other) => {
          const comparator = vector(other.characterId);
          const slopes = target.map((n, i) => (2 * weights[i] * (comparator[i] - n)) / total);
          const constant = target.reduce(
            (sum, n, i) =>
              sum +
              (weights[i] *
                (2 * baseVector[i] * (comparator[i] - n) + n * n - comparator[i] * comparator[i])) /
                total,
            0,
          );
          return {
            other: other.characterId,
            constant,
            coefficients: variables.map((v) =>
              v.delta.reduce((sum, n, i) => sum + n * slopes[i], 0),
            ),
          };
        });
      return { id, constraints };
    }),
    policy:
      'Linearized squared weighted-RMS pair margins; one actual legal response per question; diagnostic only, final result must be re-scored by Engine',
  };
}
