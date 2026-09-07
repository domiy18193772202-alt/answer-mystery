import { createHash } from 'node:crypto';
import { mkdirSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  advanceBranchState,
  presentQuestion,
  type TestAuthoringGraph,
  type TypedResponse,
} from '../packages/domain/src';
import {
  engineModelFromGraph,
  findWorldCharacterExample,
  simulateWorldExperience,
} from '../packages/application/src';
import {
  GLOBAL_DIMENSION_IDS,
  scoreTypedAttempt,
  typedResponseOptionId,
  type EngineModel,
  type GlobalDimensionId,
  type TypedAnswerInput,
} from '../packages/personality-engine/src';
import {
  GATE8_F3_KEYS,
  graphFromGate8F3Calibration,
  readGate8F3Calibration,
} from '../scripts/gate-8-f3/content-fixtures';

type CohortKind =
  | 'uniform-random'
  | 'center-biased'
  | 'extreme-biased'
  | 'consistency-biased'
  | 'noise-added'
  | 'position-biased'
  | 'short-attention'
  | 'persona';
type Target = Readonly<Record<string, number>>;

interface Persona {
  readonly id: string;
  readonly statement: string;
  readonly family: 'single-axis' | 'dual-axis' | 'reference' | 'control' | 'seeded';
  readonly target: Target;
}

interface CohortResult {
  readonly cohort: CohortKind;
  readonly samples: number;
  readonly topCharacterShare: number;
  readonly topThreeShare: number;
  readonly entropy: number;
  readonly normalizedEntropy: number;
  readonly gini: number;
  readonly zeroHitCharacters: number;
  readonly rareHitCharacters: number;
  readonly centralQuartileShare: number;
  readonly averageMatchScore: number;
  readonly distribution: readonly {
    readonly characterId: string;
    readonly name: string;
    readonly count: number;
    readonly share: number;
  }[];
  readonly dimensions: Readonly<
    Record<
      GlobalDimensionId,
      { readonly mean: number; readonly min: number; readonly max: number; readonly stddev: number }
    >
  >;
}

interface ReachabilityEvidence {
  readonly key: (typeof GATE8_F3_KEYS)[number];
  readonly world: string;
  readonly characters: number;
  readonly reached: number;
  readonly structuredSamples: number;
  readonly sampleTopOneHits: number;
  readonly deterministicSearchRecoveries: number;
  readonly unresolved: readonly string[];
  readonly diagnostics: Readonly<
    Record<
      'UNREACHABLE' | 'LOW' | 'HIGH' | 'CHARACTER_OVERLAP',
      readonly {
        readonly code: string;
        readonly characterIds: readonly string[];
        readonly value: number;
        readonly threshold: number;
      }[]
    >
  >;
  readonly examples: Readonly<Record<string, { readonly source: string; readonly digest: string }>>;
}

interface WorldSimulationEvidence {
  readonly key: (typeof GATE8_F3_KEYS)[number];
  readonly world: string;
  readonly questions: number;
  readonly characters: number;
  readonly personas: ReturnType<typeof personaEvidence>;
  readonly personaUniqueTopOne: number;
  readonly personaUniqueTopThree: number;
  readonly cohorts: readonly CohortResult[];
  readonly positionBiasEffect: number;
  readonly reachability: ReachabilityEvidence;
}

const reviewRoot = resolve('review/gate-8-f3-six-world-content-calibration-mega');
const simulatorRoot = resolve(reviewRoot, 'simulator');
const worldNames: Readonly<Record<(typeof GATE8_F3_KEYS)[number], string>> = {
  'three-kingdoms': '三国',
  shanhai: '山海经',
  'journey-west': '西游',
  'honor-of-kings': '王者荣耀',
  afterlight: '末日',
  'greek-myth': '希腊神话',
};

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

function dot(
  target: Target,
  weights: EngineModel['test']['questions'][number]['options'][number]['weights'],
) {
  return weights.reduce(
    (total, weight) => total + (target[weight.dimensionId] ?? 0) * weight.effect,
    0,
  );
}

function answerForQuestion(
  graph: TestAuthoringGraph,
  model: EngineModel,
  questionIndex: number,
  target: Target,
  cohort: CohortKind,
  random: () => number,
): TypedAnswerInput {
  const question = graph.questions[questionIndex]!;
  const modelQuestion = model.test.questions[questionIndex]!;
  const fatigueStarted = questionIndex >= Math.ceil(graph.questions.length * 0.48);
  const ranked = modelQuestion.options
    .map((option, index) => {
      const magnitude = Math.sqrt(
        option.weights.reduce((sum, weight) => sum + weight.effect * weight.effect, 0),
      );
      const labelLength = question.options.find((candidate) => candidate.id === option.optionId)!
        .label.length;
      let signal = dot(target, option.weights);
      if (cohort === 'uniform-random') signal = random();
      if (cohort === 'center-biased') signal = signal - magnitude * 0.08 + (random() * 2 - 1) * 8;
      if (cohort === 'position-biased')
        signal += (index === 0 ? 60 : index === 1 ? 25 : 0) + (random() * 2 - 1) * 8;
      if (cohort === 'noise-added') signal += (random() * 2 - 1) * 75;
      if (cohort === 'short-attention' && fatigueStarted) signal = -labelLength - index / 100;
      return { id: option.optionId, index, signal };
    })
    .sort((left, right) => right.signal - left.signal || left.index - right.index);

  let response: TypedResponse;
  if (question.type === 'slider') {
    const { min, max, step } = question.presentation!.slider!;
    const steps = Math.round((max - min) / step);
    let selectedStep: number;
    if (cohort === 'uniform-random') selectedStep = Math.floor(random() * (steps + 1));
    else if (cohort === 'center-biased') {
      const low = dot(target, modelQuestion.options[0]!.weights);
      const high = dot(target, modelQuestion.options[1]!.weights);
      selectedStep = Math.round((0.5 + Math.tanh((high - low) / 100) * 0.25) * steps);
    } else if (cohort === 'position-biased') {
      const low = dot(target, modelQuestion.options[0]!.weights);
      const high = dot(target, modelQuestion.options[1]!.weights);
      const ratio = Math.max(0, Math.min(1, 0.3 + Math.tanh((high - low) / 100) / 2));
      selectedStep = Math.round(ratio * steps);
    } else if (cohort === 'short-attention' && fatigueStarted) selectedStep = 0;
    else {
      const low = dot(target, modelQuestion.options[0]!.weights);
      const high = dot(target, modelQuestion.options[1]!.weights);
      if (cohort === 'persona' || cohort === 'extreme-biased')
        selectedStep = high >= low ? steps : 0;
      else {
        const ratio = 0.5 + Math.tanh((high - low) / 80) / 2;
        selectedStep = Math.round(ratio * steps);
      }
    }
    response = { type: 'slider', value: min + selectedStep * step };
  } else if (question.type === 'ranking') {
    response = { type: 'ranking', optionIds: ranked.map((option) => option.id) };
  } else if (question.type === 'allocation') {
    const { total, step } = question.presentation!.allocation!;
    const allocations = Object.fromEntries(
      modelQuestion.options.map((option) => [option.optionId, 0]),
    );
    const units = Math.round(total / step);
    if (cohort === 'uniform-random') {
      for (let unit = 0; unit < units; unit++)
        allocations[
          modelQuestion.options[Math.floor(random() * modelQuestion.options.length)]!.optionId
        ] += step;
    } else if (cohort === 'center-biased') {
      for (let unit = 0; unit < units; unit++)
        allocations[ranked[unit % ranked.length]!.id] += step;
    } else allocations[ranked[0]!.id] = total;
    response = { type: 'allocation', allocations };
  } else {
    response = {
      type: question.type as 'single-choice' | 'binary' | 'image-choice',
      optionId: ranked[0]!.id,
    };
  }
  return {
    questionId: question.id,
    optionId: 'optionId' in response ? response.optionId : typedResponseOptionId(question.id),
    response,
  };
}

function answerGraph(
  graph: TestAuthoringGraph,
  target: Target,
  cohort: CohortKind,
  seed: number,
): readonly TypedAnswerInput[] {
  const model = engineModelFromGraph(graph);
  const random = seeded(seed);
  let branchState = { ...graph.test.experience!.initialBranchState };
  return graph.questions.map((question, questionIndex) => {
    presentQuestion(question, branchState);
    const answer = answerForQuestion(graph, model, questionIndex, target, cohort, random);
    branchState = {
      ...advanceBranchState(question.presentation, answer.response!, branchState),
    };
    return answer;
  });
}

function scoreAnswers(graph: TestAuthoringGraph, answers: readonly TypedAnswerInput[]) {
  return scoreTypedAttempt(
    engineModelFromGraph(graph),
    graph.questions.map((question) => ({
      questionId: question.id,
      type: question.type,
      presentation: question.presentation,
    })),
    answers,
  ).score;
}

function targetForCohort(
  cohort: CohortKind,
  dimensions: readonly string[],
  random: () => number,
): Target {
  if (cohort === 'uniform-random') return {};
  if (cohort === 'center-biased')
    return Object.fromEntries(
      dimensions.map((dimension) => [dimension, (random() * 2 - 1) * 0.28]),
    );
  if (cohort === 'extreme-biased')
    return Object.fromEntries(dimensions.map((dimension) => [dimension, random() < 0.5 ? -1 : 1]));
  return Object.fromEntries(dimensions.map((dimension) => [dimension, random() * 2 - 1]));
}

function entropy(counts: readonly number[]): number {
  const total = counts.reduce((sum, count) => sum + count, 0);
  return -counts.reduce((sum, count) => {
    if (!count) return sum;
    const probability = count / total;
    return sum + probability * Math.log(probability);
  }, 0);
}

function gini(counts: readonly number[]): number {
  const sorted = [...counts].sort((left, right) => left - right);
  const total = sorted.reduce((sum, count) => sum + count, 0);
  if (!total) return 0;
  const numerator = sorted.reduce(
    (sum, count, index) => sum + (2 * (index + 1) - sorted.length - 1) * count,
    0,
  );
  return numerator / (sorted.length * total);
}

function simulateCohort(
  graph: TestAuthoringGraph,
  cohort: Exclude<CohortKind, 'persona'>,
  samples: number,
  seed: number,
): CohortResult {
  const model = engineModelFromGraph(graph);
  const dimensions = Object.keys(model.test.dimensionWeights ?? {});
  const random = seeded(seed);
  const counts = Object.fromEntries(graph.characters.map((character) => [character.id, 0]));
  const dimensionValues = Object.fromEntries(
    GLOBAL_DIMENSION_IDS.map((dimension) => [dimension, [] as number[]]),
  ) as Record<GlobalDimensionId, number[]>;
  const centralCharacters = new Set(
    [...graph.characters]
      .map((character) => ({
        id: character.id,
        distance: Math.sqrt(
          GLOBAL_DIMENSION_IDS.reduce((sum, dimension) => {
            const value = character.vectors.find(
              (vector) => vector.dimensionId === dimension,
            )!.value;
            return sum + (value - 50) ** 2;
          }, 0),
        ),
      }))
      .sort((left, right) => left.distance - right.distance)
      .slice(0, Math.ceil(graph.characters.length / 4))
      .map((character) => character.id),
  );
  let centralCount = 0;
  let matchScoreTotal = 0;
  for (let sample = 0; sample < samples; sample++) {
    const target = targetForCohort(cohort, dimensions, random);
    const answers = answerGraph(graph, target, cohort, Math.floor(random() * 2 ** 31));
    const score = scoreAnswers(graph, answers);
    counts[score.finalCharacterId]++;
    if (centralCharacters.has(score.finalCharacterId)) centralCount++;
    matchScoreTotal += score.matchScore;
    for (const dimension of GLOBAL_DIMENSION_IDS)
      dimensionValues[dimension].push(score.globalVector[dimension].normalized);
  }
  const names = new Map(graph.characters.map((character) => [character.id, character.name]));
  const distribution = Object.entries(counts)
    .map(([characterId, count]) => ({
      characterId,
      name: names.get(characterId)!,
      count,
      share: count / samples,
    }))
    .sort(
      (left, right) =>
        right.count - left.count || left.characterId.localeCompare(right.characterId),
    );
  const values = distribution.map((entry) => entry.count);
  const observedEntropy = entropy(values);
  const dimensionsSummary = Object.fromEntries(
    GLOBAL_DIMENSION_IDS.map((dimension) => {
      const entries = dimensionValues[dimension];
      const mean = entries.reduce((sum, value) => sum + value, 0) / entries.length;
      return [
        dimension,
        {
          mean,
          min: Math.min(...entries),
          max: Math.max(...entries),
          stddev: Math.sqrt(
            entries.reduce((sum, value) => sum + (value - mean) ** 2, 0) / entries.length,
          ),
        },
      ];
    }),
  ) as CohortResult['dimensions'];
  return {
    cohort,
    samples,
    topCharacterShare: distribution[0]!.share,
    topThreeShare: distribution.slice(0, 3).reduce((sum, entry) => sum + entry.share, 0),
    entropy: observedEntropy,
    normalizedEntropy: observedEntropy / Math.log(distribution.length),
    gini: gini(values),
    zeroHitCharacters: distribution.filter((entry) => entry.count === 0).length,
    rareHitCharacters: distribution.filter((entry) => entry.count > 0 && entry.share < 0.005)
      .length,
    centralQuartileShare: centralCount / samples,
    averageMatchScore: matchScoreTotal / samples,
    distribution,
    dimensions: dimensionsSummary,
  };
}

const referencePersonas: readonly Persona[] = [
  {
    id: 'ref-big-bet',
    statement: '我宁可赌大机会也不接受慢慢磨',
    family: 'reference',
    target: { risk: 1, dominance: 0.7 },
  },
  {
    id: 'ref-certain',
    statement: '我宁可错过机会也不做不确定的事',
    family: 'reference',
    target: { risk: -1, structure: 0.8 },
  },
  {
    id: 'ref-distrust',
    statement: '我很难相信陌生人',
    family: 'reference',
    target: { decisionWarmth: -1, risk: -0.5 },
  },
  {
    id: 'ref-outcome',
    statement: '只要能达到目标，我愿意违反规则',
    family: 'reference',
    target: { principle: -1, exploration: 0.5 },
  },
  {
    id: 'ref-rules',
    statement: '规则本身比结果重要',
    family: 'reference',
    target: { principle: 1, structure: 0.7 },
  },
  {
    id: 'ref-control',
    statement: '我喜欢掌控局面',
    family: 'reference',
    target: { dominance: 1, structure: 0.5 },
  },
  {
    id: 'ref-not-decide',
    statement: '我不喜欢替别人决定',
    family: 'reference',
    target: { dominance: -1, decisionWarmth: 0.5 },
  },
  {
    id: 'ref-team',
    statement: '我愿意为团队牺牲个人收益',
    family: 'reference',
    target: { decisionWarmth: 1, socialEnergy: 0.5 },
  },
  {
    id: 'ref-self',
    statement: '我更关心自己的收益',
    family: 'reference',
    target: { decisionWarmth: -1, principle: -0.5 },
  },
  {
    id: 'ref-act-pressure',
    statement: '遇到压力我会立刻行动',
    family: 'reference',
    target: { stress: 1, dominance: 0.6 },
  },
  {
    id: 'ref-reset-pressure',
    statement: '遇到压力我会停下来重整',
    family: 'reference',
    target: { stress: -1, structure: 0.7 },
  },
  {
    id: 'ref-unknown',
    statement: '未知本身就很吸引我',
    family: 'reference',
    target: { exploration: 1, risk: 0.6 },
  },
];

function buildPersonas(): readonly Persona[] {
  const single = GLOBAL_DIMENSION_IDS.flatMap((dimension) =>
    ([-1, 1] as const).map((direction) => ({
      id: `single-${dimension}-${direction < 0 ? 'low' : 'high'}`,
      statement: `${dimension} ${direction < 0 ? '极低' : '极高'}`,
      family: 'single-axis' as const,
      target: { [dimension]: direction },
    })),
  );
  const dual = Array.from({ length: 24 }, (_, index) => {
    const first = GLOBAL_DIMENSION_IDS[index % GLOBAL_DIMENSION_IDS.length]!;
    let second = GLOBAL_DIMENSION_IDS[(index * 3 + 1) % GLOBAL_DIMENSION_IDS.length]!;
    if (first === second)
      second =
        GLOBAL_DIMENSION_IDS[
          (GLOBAL_DIMENSION_IDS.indexOf(first) + 1) % GLOBAL_DIMENSION_IDS.length
        ]!;
    const firstValue = index % 2 ? -1 : 1;
    const secondValue = Math.floor(index / 2) % 2 ? -1 : 1;
    return {
      id: `dual-${index + 1}-${first}-${second}`,
      statement: `${first} ${firstValue > 0 ? '高' : '低'} + ${second} ${secondValue > 0 ? '高' : '低'}`,
      family: 'dual-axis' as const,
      target: { [first]: firstValue, [second]: secondValue },
    };
  });
  const controls: readonly Persona[] = [
    { id: 'control-neutral', statement: '八维居中', family: 'control', target: {} },
    {
      id: 'control-all-high',
      statement: '八维全部偏高',
      family: 'control',
      target: Object.fromEntries(GLOBAL_DIMENSION_IDS.map((dimension) => [dimension, 1])),
    },
    {
      id: 'control-all-low',
      statement: '八维全部偏低',
      family: 'control',
      target: Object.fromEntries(GLOBAL_DIMENSION_IDS.map((dimension) => [dimension, -1])),
    },
    {
      id: 'control-alternating',
      statement: '高低强冲突',
      family: 'control',
      target: Object.fromEntries(
        GLOBAL_DIMENSION_IDS.map((dimension, index) => [dimension, index % 2 ? -1 : 1]),
      ),
    },
  ];
  const random = seeded(8301);
  const generated = Array.from({ length: 16 }, (_, index) => ({
    id: `seeded-${index + 1}`,
    statement: `固定种子组合人格 ${index + 1}`,
    family: 'seeded' as const,
    target: Object.fromEntries(
      GLOBAL_DIMENSION_IDS.map((dimension) => [
        dimension,
        Math.round((random() * 2 - 1) * 100) / 100,
      ]),
    ),
  }));
  return [...single, ...dual, ...controls, ...referencePersonas, ...generated];
}

function responseLabel(
  question: TestAuthoringGraph['questions'][number],
  answer: TypedAnswerInput,
): string {
  const response = answer.response!;
  if ('optionId' in response)
    return question.options.find((option) => option.id === response.optionId)!.label;
  if (response.type === 'slider') return `滑杆 ${response.value}`;
  if (response.type === 'ranking')
    return response.optionIds
      .map((id) => question.options.find((option) => option.id === id)!.label)
      .join(' > ');
  return Object.entries(response.allocations)
    .filter(([, value]) => value > 0)
    .map(([id, value]) => `${question.options.find((option) => option.id === id)!.label}=${value}`)
    .join('；');
}

function personaEvidence(graph: TestAuthoringGraph, personas: readonly Persona[]) {
  return personas.map((persona, index) => {
    const answers = answerGraph(graph, persona.target, 'persona', 9100 + index);
    const score = scoreAnswers(graph, answers);
    const samples = [0, Math.floor(graph.questions.length / 2), graph.questions.length - 1].map(
      (questionIndex) => ({
        questionId: graph.questions[questionIndex]!.id,
        prompt: graph.questions[questionIndex]!.prompt,
        answer: responseLabel(graph.questions[questionIndex]!, answers[questionIndex]!),
      }),
    );
    return {
      personaId: persona.id,
      statement: persona.statement,
      family: persona.family,
      target: persona.target,
      finalCharacterId: score.finalCharacterId,
      finalCharacterName: graph.characters.find(
        (character) => character.id === score.finalCharacterId,
      )!.name,
      topThree: score.topMatches.slice(0, 3).map((match) => ({
        characterId: match.characterId,
        name: graph.characters.find((character) => character.id === match.characterId)!.name,
        similarity: match.similarity,
      })),
      dimensions: Object.fromEntries(
        GLOBAL_DIMENSION_IDS.map((dimension) => [
          dimension,
          score.globalVector[dimension].normalized,
        ]),
      ),
      answerSignature: createHash('sha256').update(JSON.stringify(answers)).digest('hex'),
      samples,
    };
  });
}

function totalVariation(left: CohortResult, right: CohortResult): number {
  const rightShares = new Map(right.distribution.map((entry) => [entry.characterId, entry.share]));
  return (
    left.distribution.reduce(
      (sum, entry) => sum + Math.abs(entry.share - (rightShares.get(entry.characterId) ?? 0)),
      0,
    ) / 2
  );
}

function pct(value: number): string {
  return `${(value * 100).toFixed(1)}%`;
}

function fixed(value: number): string {
  return value.toFixed(3);
}

function writeJson(name: string, value: unknown) {
  mkdirSync(simulatorRoot, { recursive: true });
  writeFileSync(resolve(simulatorRoot, name), JSON.stringify(value, null, 2) + '\n');
}

function writeMarkdown(name: string, lines: readonly string[]) {
  mkdirSync(reviewRoot, { recursive: true });
  writeFileSync(resolve(reviewRoot, name), lines.join('\n') + '\n');
}

describe('Gate 8 F3 deterministic content personas', () => {
  it('separates all 16 single-axis extremes through the unchanged typed Engine in every world', () => {
    const personas = buildPersonas();
    expect(personas).toHaveLength(72);
    for (const key of GATE8_F3_KEYS) {
      const graph = graphFromGate8F3Calibration(key);
      const evidence = personaEvidence(
        graph,
        personas.filter((persona) => persona.family === 'single-axis'),
      );
      for (const dimension of GLOBAL_DIMENSION_IDS) {
        const low = evidence.find((entry) => entry.personaId === `single-${dimension}-low`)!;
        const high = evidence.find((entry) => entry.personaId === `single-${dimension}-high`)!;
        expect(
          high.dimensions[dimension],
          `${key}:${dimension} high persona must score above low persona`,
        ).toBeGreaterThan(low.dimensions[dimension]);
        expect(high.answerSignature).not.toBe(low.answerSignature);
      }
    }
  });

  it.runIf(process.env.GATE8_F3_REVIEW_OUTPUT === '1')(
    'records realistic cohorts, 72 personas and 136/136 actual Engine examples',
    () => {
      const bundle = readGate8F3Calibration();
      const personas = buildPersonas();
      const cohortKinds = [
        'uniform-random',
        'center-biased',
        'extreme-biased',
        'consistency-biased',
        'noise-added',
        'position-biased',
        'short-attention',
      ] as const;
      const worlds: WorldSimulationEvidence[] = [];
      const reachability: ReachabilityEvidence[] = [];
      for (const [worldIndex, key] of GATE8_F3_KEYS.entries()) {
        const graph = graphFromGate8F3Calibration(key, bundle);
        const personaResults = personaEvidence(graph, personas);
        const cohorts = cohortKinds.map((cohort, cohortIndex) =>
          simulateCohort(graph, cohort, 800, 20260901 + worldIndex * 100 + cohortIndex),
        );
        const positionBiasEffect = totalVariation(
          cohorts.find((cohort) => cohort.cohort === 'position-biased')!,
          cohorts.find((cohort) => cohort.cohort === 'consistency-biased')!,
        );
        const structured = simulateWorldExperience(graph, {
          sampleCount: 10_000,
          seed: 20260901,
          strategy: 'structured_profiles',
        });
        const examples: Record<string, { source: string; digest: string }> = {};
        for (const [characterId, answers] of Object.entries(structured.goldenAnswers))
          examples[characterId] = {
            source: '10k-structured-sample',
            digest: createHash('sha256').update(JSON.stringify(answers)).digest('hex'),
          };
        const unresolved = [];
        for (const character of graph.characters) {
          if (!examples[character.id]) {
            const answer = findWorldCharacterExample(graph, character.id);
            if (!answer) unresolved.push(character.id);
            else {
              expect(scoreAnswers(graph, answer).finalCharacterId).toBe(character.id);
              examples[character.id] = {
                source: 'bounded-deterministic-search',
                digest: createHash('sha256').update(JSON.stringify(answer)).digest('hex'),
              };
            }
          }
        }
        expect(unresolved, `${key} character reachability`).toEqual([]);
        const diagnostics = {
          UNREACHABLE: structured.diagnostics.filter(
            (diagnostic) => diagnostic.code === 'UNREACHABLE_CHARACTER',
          ),
          LOW: structured.diagnostics.filter((diagnostic) => diagnostic.code === 'LOW_HIT_RATE'),
          HIGH: structured.diagnostics.filter((diagnostic) => diagnostic.code === 'HIGH_HIT_RATE'),
          CHARACTER_OVERLAP: structured.diagnostics.filter(
            (diagnostic) => diagnostic.code === 'CHARACTER_OVERLAP',
          ),
        };
        const worldReachability = {
          key,
          world: worldNames[key],
          characters: graph.characters.length,
          reached: Object.keys(examples).length,
          structuredSamples: structured.sampleCount,
          sampleTopOneHits: graph.characters.length - structured.unreachableCharacters.length,
          deterministicSearchRecoveries: Object.values(examples).filter(
            (entry) => entry.source === 'bounded-deterministic-search',
          ).length,
          unresolved,
          diagnostics,
          examples,
        };
        reachability.push(worldReachability);
        worlds.push({
          key,
          world: worldNames[key],
          questions: graph.questions.length,
          characters: graph.characters.length,
          personas: personaResults,
          personaUniqueTopOne: new Set(personaResults.map((entry) => entry.finalCharacterId)).size,
          personaUniqueTopThree: new Set(
            personaResults.flatMap((entry) => entry.topThree.map((match) => match.characterId)),
          ).size,
          cohorts,
          positionBiasEffect,
          reachability: worldReachability,
        });
      }
      expect(reachability.reduce((sum, world) => sum + world.reached, 0)).toBe(136);
      writeJson('f3-content-simulation.json', {
        gate: bundle.gate,
        calibrationHash: bundle.contentHash,
        engineAlgorithm: 'unchanged WEIGHTED_RMS_DISTANCE_V1 through scoreTypedAttempt',
        deterministicPersonaCount: personas.length,
        cohortSamplesPerWorld: 800 * cohortKinds.length,
        structuredReachabilitySamplesPerWorld: 10_000,
        realUserData: 'PENDING',
        worlds,
      });
      writeJson('character-reachability.json', {
        calibrationHash: bundle.contentHash,
        totalCharacters: 136,
        actualEngineTopOneReached: reachability.reduce((sum, world) => sum + world.reached, 0),
        syntheticOnly: true,
        worlds: reachability,
      });

      const personaLines = [
        '# Gate 8 F3 Synthetic Persona Report',
        '',
        `- Calibration bundle: \`${bundle.contentHash}\``,
        '- Engine: existing `scoreTypedAttempt` + frozen `WEIGHTED_RMS_DISTANCE_V1`',
        `- Deterministic personas: ${personas.length} (16 single-axis, 24 dual-axis, 12 named reference, 4 controls, 16 seeded combinations)`,
        '- This is synthetic diagnostic evidence, not real-user validation.',
        '',
        '## World-level dispersion',
        '',
        '| World | Characters | Persona unique Top 1 | Persona unique Top 3 |',
        '|---|---:|---:|---:|',
        ...worlds.map(
          (world) =>
            `| ${world.world} | ${world.characters} | ${world.personaUniqueTopOne} | ${world.personaUniqueTopThree} |`,
        ),
        '',
        '## Single-axis extreme separation',
        '',
        'Each cell is `low → high (delta)` from the real normalized Engine score. Every pair also produced a different complete answer signature.',
        '',
        '| World | ' + GLOBAL_DIMENSION_IDS.join(' | ') + ' |',
        '|---|' + GLOBAL_DIMENSION_IDS.map(() => '---:').join('|') + '|',
        ...worlds.map((world) => {
          const cells = GLOBAL_DIMENSION_IDS.map((dimension) => {
            const low = world.personas.find(
              (entry) => entry.personaId === `single-${dimension}-low`,
            )!;
            const high = world.personas.find(
              (entry) => entry.personaId === `single-${dimension}-high`,
            )!;
            const lowValue = low.dimensions[dimension];
            const highValue = high.dimensions[dimension];
            return `${lowValue.toFixed(1)} → ${highValue.toFixed(1)} (+${(highValue - lowValue).toFixed(1)})`;
          });
          return `| ${world.world} | ${cells.join(' | ')} |`;
        }),
        '',
        '## Twelve named extreme personas across all six worlds',
        '',
        '| Persona | ' + GATE8_F3_KEYS.map((key) => worldNames[key]).join(' | ') + ' |',
        '|---|' + GATE8_F3_KEYS.map(() => '---').join('|') + '|',
        ...referencePersonas.map(
          (persona) =>
            `| ${persona.statement} | ${worlds
              .map(
                (world) =>
                  world.personas.find((entry) => entry.personaId === persona.id)!
                    .finalCharacterName,
              )
              .join(' | ')} |`,
        ),
        '',
        'Concrete prompt/answer samples for the first, middle and last question of every named persona/world are stored in `simulator/f3-content-simulation.json`; answer hashes make reruns comparable.',
        '',
        '## Interpretation boundary',
        '',
        'The diagnostic establishes that both ends of every frozen global dimension select different legal behaviors and produce separated normalized scores in every world. It does not claim that each persona must map to a unique character, nor that synthetic frequency predicts production users.',
      ];
      writeMarkdown('synthetic-persona-report.md', personaLines);

      const distributionLines = [
        '# Gate 8 F3 Realistic Response Distribution Simulation',
        '',
        `- Calibration bundle: \`${bundle.contentHash}\``,
        '- Seven explicitly different synthetic response policies were scored by the unchanged real Engine.',
        '- 800 samples per cohort × 7 cohorts × 6 worlds = 33,600 content-realistic cohort attempts.',
        '- A separate 10,000 structured samples per world plus bounded deterministic recovery retained actual Engine top-1 reachability for 136/136 characters.',
        '- `REAL_USER_DATA=PENDING`: synthetic policies cannot prove the distribution of actual Chinese users.',
        '',
        '## Cohort concentration metrics',
        '',
        '| World | Cohort | Top 1 | Top 3 | Norm entropy | Gini | Zero | Rare <0.5% | Central quartile |',
        '|---|---|---:|---:|---:|---:|---:|---:|---:|',
        ...worlds.flatMap((world) =>
          world.cohorts.map(
            (cohort) =>
              `| ${world.world} | ${cohort.cohort} | ${pct(cohort.topCharacterShare)} | ${pct(cohort.topThreeShare)} | ${fixed(cohort.normalizedEntropy)} | ${fixed(cohort.gini)} | ${cohort.zeroHitCharacters} | ${cohort.rareHitCharacters} | ${pct(cohort.centralQuartileShare)} |`,
          ),
        ),
        '',
        '## Position bias sensitivity',
        '',
        'The value is total-variation distance between the position-biased and consistency-biased Top-1 distributions. It is a sensitivity measurement, not a pass/fail threshold.',
        '',
        '| World | Distribution shift |',
        '|---|---:|',
        ...worlds.map((world) => `| ${world.world} | ${fixed(world.positionBiasEffect)} |`),
        '',
        '## Character reachability',
        '',
        '| World | Characters | 10k sample Top-1 hits | Search recoveries | Final reached |',
        '|---|---:|---:|---:|---:|',
        ...reachability.map(
          (world) =>
            `| ${world.world} | ${world.characters} | ${world.sampleTopOneHits} | ${world.deterministicSearchRecoveries} | ${world.reached} |`,
        ),
        `| **Total** | **136** |  |  | **${reachability.reduce((sum, world) => sum + world.reached, 0)}** |`,
        '',
        '## Existing structured-simulator diagnostics',
        '',
        'Counts below preserve the existing application-service diagnostic definitions and thresholds; this F3 evidence does not redefine or suppress them.',
        '',
        '| World | UNREACHABLE | LOW | HIGH | CHARACTER_OVERLAP |',
        '|---|---:|---:|---:|---:|',
        ...reachability.map(
          (world) =>
            `| ${world.world} | ${world.diagnostics.UNREACHABLE.length} | ${world.diagnostics.LOW.length} | ${world.diagnostics.HIGH.length} | ${world.diagnostics.CHARACTER_OVERLAP.length} |`,
        ),
        '',
        '## Reading the result',
        '',
        'Uniform, center-biased, extreme-biased, internally consistent, noisy, position-biased and fatigue-proxy users do not represent population estimates. They are stress tests for collapse, tail starvation and interaction bias. Character-level distributions and dimension min/mean/max/stddev are preserved in `simulator/f3-content-simulation.json` so any conspicuous concentration can be reviewed without inventing one universal percentage threshold.',
        '',
        '`SIMULATION_STATUS=SIMULATION_PASS_REAL_USER_DATA_PENDING`',
      ];
      writeMarkdown('realistic-distribution-report.md', distributionLines);
    },
    600000,
  );
});
