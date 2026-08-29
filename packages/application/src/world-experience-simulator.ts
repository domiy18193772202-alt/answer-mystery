import {
  advanceBranchState,
  presentQuestion,
  type GenderPreference,
  type TypedResponse,
  type TestAuthoringGraph,
} from '@answer-mystery/domain';
import {
  scoreTypedAttempt,
  selectPreferredCharacter,
  simulateModel,
  typedResponseOptionId,
  type SimulationInput,
  type SimulationResult,
  type TypedAnswerInput,
} from '@answer-mystery/personality-engine';
import { engineModelFromGraph } from './studio-graph';

export interface WorldSimulationResult extends SimulationResult {
  readonly preferenceDistributions: Readonly<
    Record<GenderPreference, Readonly<Record<string, number>>>
  >;
  readonly branchVariantVisits: Readonly<Record<string, number>>;
  readonly unvisitedBranchVariants: readonly string[];
  readonly goldenAnswers: Readonly<Record<string, readonly TypedAnswerInput[]>>;
  readonly samplingPolicy: string;
  readonly rawRankingPreserved: true;
}

function seeded(seed: number) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
  };
}

/** Synthetic samples only. Reuses the Engine, with real typed responses and pinned branch rules. */
export function simulateWorldExperience(
  graph: TestAuthoringGraph,
  input: Pick<SimulationInput, 'sampleCount' | 'seed' | 'strategy'>,
): WorldSimulationResult {
  if (!graph.test.experience) throw new Error('WORLD_EXPERIENCE_REQUIRED');
  if (
    !Number.isInteger(input.sampleCount) ||
    input.sampleCount < 1 ||
    input.sampleCount > 100000 ||
    !Number.isInteger(input.seed)
  )
    throw new Error('INVALID_SIMULATION_INPUT');
  const model = engineModelFromGraph(graph);
  // One legacy sample supplies structural coverage and pairwise character distances only.
  const structural = simulateModel({ model, ...input, sampleCount: 1 });
  const random = seeded(input.seed);
  const configs = graph.questions.map((q) => ({
    questionId: q.id,
    type: q.type,
    presentation: q.presentation,
  }));
  const profiles = graph.characters.map((c) => {
    if (!c.profile) throw new Error('CHARACTER_PROFILE_REQUIRED');
    return c.profile;
  });
  const emptyCounts = () => Object.fromEntries(model.characters.map((c) => [c.characterId, 0]));
  const preferenceDistributions = {
    unrestricted: emptyCounts(),
    preferMale: emptyCounts(),
    preferFemale: emptyCounts(),
  };
  const branchVariantVisits: Record<string, number> = {};
  const goldenAnswers: Record<string, readonly TypedAnswerInput[]> = {};
  const optionSelectionCounts: Record<string, Record<string, number>> = {};
  for (let sample = 0; sample < input.sampleCount; sample++) {
    let state = { ...graph.test.experience.initialBranchState };
    const target = Object.fromEntries(
      Object.keys(model.test.dimensionWeights ?? {}).map((d) => [d, random() * 2 - 1]),
    );
    const answers: TypedAnswerInput[] = graph.questions.map((q, index) => {
      const presented = presentQuestion(q, state);
      const branchKey = `${q.id}:${presented.variantId}`;
      branchVariantVisits[branchKey] = (branchVariantVisits[branchKey] ?? 0) + 1;
      const options = model.test.questions[index].options;
      const ordered = options
        .map((o) => ({
          id: o.optionId,
          signal:
            input.strategy === 'structured_profiles'
              ? o.weights.reduce((sum, w) => sum + (target[w.dimensionId] ?? 0) * w.effect, 0) +
                random() * 0.35
              : random(),
        }))
        .sort((a, b) => b.signal - a.signal || a.id.localeCompare(b.id));
      let response: TypedResponse;
      if (q.type === 'slider') {
        const { min, max, step } = q.presentation!.slider!;
        const t =
          input.strategy === 'structured_profiles'
            ? ordered[0].id === options[1].optionId
              ? 0.55 + random() * 0.45
              : random() * 0.45
            : random();
        response = {
          type: 'slider',
          value: min + Math.round(t * Math.floor((max - min) / step)) * step,
        };
      } else if (q.type === 'ranking')
        response = { type: 'ranking', optionIds: ordered.map((o) => o.id) };
      else if (q.type === 'allocation') {
        const { total, step } = q.presentation!.allocation!;
        const allocations = Object.fromEntries(options.map((o) => [o.optionId, 0]));
        let remaining = total / step;
        for (const [i, o] of ordered.entries()) {
          const units =
            i === ordered.length - 1 ? remaining : Math.floor(random() * (remaining + 1));
          allocations[o.id] = units * step;
          remaining -= units;
        }
        response = { type: 'allocation', allocations };
      } else
        response = {
          type: q.type as 'single-choice' | 'binary' | 'image-choice',
          optionId: ordered[0].id,
        };
      state = { ...advanceBranchState(q.presentation, response, state) };
      const optionId = 'optionId' in response ? response.optionId : typedResponseOptionId(q.id);
      const counts = (optionSelectionCounts[q.id] ??= {});
      counts[optionId] = (counts[optionId] ?? 0) + 1;
      return { questionId: q.id, optionId, response };
    });
    const { score } = scoreTypedAttempt(model, configs, answers);
    goldenAnswers[score.finalCharacterId] ??= answers;
    for (const preference of ['unrestricted', 'preferMale', 'preferFemale'] as const) {
      const selection = selectPreferredCharacter(
        score.topMatches,
        profiles,
        preference,
        graph.test.experience.genderPreferenceMode,
        graph.test.experience.minPreferredGenderCandidates,
      );
      preferenceDistributions[preference][selection.selected.characterId]++;
    }
  }
  const characterHitCounts = preferenceDistributions.unrestricted;
  const characterHitRates = Object.fromEntries(
    Object.entries(characterHitCounts).map(([id, n]) => [id, n / input.sampleCount]),
  );
  const distribution = Object.entries(characterHitCounts).map(([characterId, count]) => ({
    characterId,
    count,
    rate: characterHitRates[characterId],
  }));
  const unreachableCharacters = distribution.filter((d) => !d.count).map((d) => d.characterId);
  const unvisitedBranchVariants = graph.questions
    .flatMap((q) => (q.presentation?.branch?.variants ?? []).map((v) => `${q.id}:${v.id}`))
    .filter((key) => !branchVariantVisits[key]);
  const diagnostics: SimulationResult['diagnostics'][number][] = [];
  for (const d of distribution) {
    if (!d.count)
      diagnostics.push({
        code: 'UNREACHABLE_CHARACTER',
        characterIds: [d.characterId],
        value: 0,
        threshold: 0,
      });
    else if (d.rate < 0.01)
      diagnostics.push({
        code: 'LOW_HIT_RATE',
        characterIds: [d.characterId],
        value: d.rate,
        threshold: 0.01,
      });
    if (d.rate > 0.5)
      diagnostics.push({
        code: 'HIGH_HIT_RATE',
        characterIds: [d.characterId],
        value: d.rate,
        threshold: 0.5,
      });
  }
  for (const pair of structural.characterPairDistances)
    if (pair.distance < 8)
      diagnostics.push({
        code: 'CHARACTER_OVERLAP',
        characterIds: [pair.characterA, pair.characterB],
        value: pair.distance,
        threshold: 8,
      });
  return {
    ...structural,
    ...input,
    characterHitCounts,
    characterHitRates,
    distribution,
    optionSelectionCounts,
    unreachableCharacters,
    diagnostics,
    preferenceDistributions,
    branchVariantVisits,
    unvisitedBranchVariants,
    goldenAnswers,
    samplingPolicy:
      'seeded typed responses; structured_profiles uses independent latent dimension preferences; zero hits means unobserved, not a mathematical impossibility',
    rawRankingPreserved: true,
  };
}
