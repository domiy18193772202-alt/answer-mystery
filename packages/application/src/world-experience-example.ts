import type { TestAuthoringGraph, TypedResponse } from '@answer-mystery/domain';
import {
  scoreTypedAttempt,
  typedResponseOptionId,
  type TypedAnswerInput,
} from '@answer-mystery/personality-engine';
import { engineModelFromGraph } from './studio-graph';

/** Bounded legal candidates for an authoring preview; never changes validation or scoring. */
export function previewResponseCandidates(
  q: TestAuthoringGraph['questions'][number],
): TypedResponse[] {
  const ids = q.options.map((o) => o.id);
  if (q.type === 'slider') {
    const { min, max, step } = q.presentation!.slider!,
      steps = Math.round((max - min) / step);
    return [
      ...new Set(
        Array.from({ length: Math.min(steps, 256) + 1 }, (_, i) =>
          Math.round((i * steps) / Math.min(steps, 256)),
        ),
      ),
    ].map((n) => ({ type: 'slider', value: min + n * step }));
  }
  if (q.type === 'ranking') {
    const values: TypedResponse[] = [];
    const permute = (rest: string[], order: string[]) => {
      if (values.length >= 1024) return;
      if (!rest.length) {
        values.push({ type: 'ranking', optionIds: order });
        return;
      }
      for (const id of rest)
        permute(
          rest.filter((other) => other !== id),
          [...order, id],
        );
    };
    permute(ids, []);
    return values;
  }
  if (q.type === 'allocation') {
    const { total, step } = q.presentation!.allocation!,
      values: TypedResponse[] = [];
    const allocate = (index: number, remaining: number, allocations: Record<string, number>) => {
      if (values.length >= 1024) return;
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

/**
 * Search only: squared RMS pair margins are additive across answer contributions.
 * Their deltas are measured by the actual Engine, then searched with a fixed seed.
 * Every returned example is re-scored and must really be raw top-1. No forced identity.
 */
export function findWorldCharacterExample(
  graph: TestAuthoringGraph,
  characterId: string,
): readonly TypedAnswerInput[] | undefined {
  const model = engineModelFromGraph(graph);
  if (!model.characters.some((c) => c.characterId === characterId)) return undefined;
  const configs = graph.questions.map((q) => ({
    questionId: q.id,
    type: q.type,
    presentation: q.presentation,
  }));
  const choices = graph.questions.map((q) =>
    previewResponseCandidates(q).map((response) => ({
      questionId: q.id,
      optionId: 'optionId' in response ? response.optionId : typedResponseOptionId(q.id),
      response,
    })),
  );
  const base = choices.map((list) => list[0]);
  const score = (answers: readonly TypedAnswerInput[]) =>
    scoreTypedAttempt(model, configs, answers).score;
  const initial = score(base);
  if (initial.finalCharacterId === characterId) return base;
  const others = initial.topMatches
    .filter((m) => m.characterId !== characterId)
    .map((m) => m.characterId);
  const margins = (result: ReturnType<typeof score>) => {
    const target = result.topMatches.find((m) => m.characterId === characterId)!.distance ** 2;
    return others.map(
      (id) => target - result.topMatches.find((m) => m.characterId === id)!.distance ** 2,
    );
  };
  const origin = margins(initial);
  const effects = choices.map((list, index) =>
    list.map((answer, option) => {
      if (!option) return origin.map(() => 0);
      const answers = [...base];
      answers[index] = answer;
      const result = margins(score(answers));
      return result.map((n, i) => n - origin[i]);
    }),
  );
  let randomState = 20260828;
  for (const character of characterId)
    randomState = (Math.imul(randomState, 31) + character.charCodeAt(0)) >>> 0;
  const random = () => {
    randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0;
    return randomState / 4294967296;
  };
  const actual = (indices: number[]) => {
    const answers = indices.map((option, index) => choices[index][option]);
    return score(answers).finalCharacterId === characterId ? answers : undefined;
  };
  for (let restart = 0; restart < 16; restart++) {
    const indices = choices.map((list) => Math.floor(random() * list.length));
    let current = origin.map(
      (n, i) => n + indices.reduce((sum, option, index) => sum + effects[index][option][i], 0),
    );
    let value = Math.max(...current);
    for (let iteration = 0; iteration < 8000; iteration++) {
      if (value < -1e-7) {
        const example = actual(indices);
        if (example) return example;
      }
      const index = Math.floor(random() * choices.length),
        old = effects[index][indices[index]];
      let option = Math.floor(random() * choices[index].length);
      let next = current.map((n, i) => n + effects[index][option][i] - old[i]),
        nextValue = Math.max(...next);
      if (iteration % 8 === 0)
        for (let candidate = 0; candidate < choices[index].length; candidate++) {
          const trial = current.map((n, i) => n + effects[index][candidate][i] - old[i]),
            candidateValue = Math.max(...trial);
          if (candidateValue < nextValue) {
            option = candidate;
            next = trial;
            nextValue = candidateValue;
          }
        }
      const temperature = 70 * Math.pow(0.001, iteration / 8000);
      if (nextValue < value || random() < Math.exp((value - nextValue) / temperature)) {
        indices[index] = option;
        current = next;
        value = nextValue;
      }
    }
  }
  return undefined;
}
