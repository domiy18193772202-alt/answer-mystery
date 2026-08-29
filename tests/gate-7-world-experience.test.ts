import { describe, expect, it } from 'vitest';
import {
  advanceBranchState,
  presentQuestion,
  type CharacterProfile,
  type QuestionPresentationConfig,
} from '../packages/domain/src';
import { canonicalThreeKingdomsRuntime } from '../packages/application/src/attempt-runtime-definition';
import {
  scoreAttempt,
  scoreTypedAttempt,
  selectPreferredCharacter,
  typedResponseOptionId,
  type EngineModel,
} from '../packages/personality-engine/src';
import {
  genderPreferenceSchema,
  questionPresentationSchema,
  typedResponseSchema,
  worldExperienceSchema,
} from '../packages/schemas/src';
import { GATE7_KEYS, graphFromGate7Pack, readGate7Pack } from '../scripts/gate-7/content-fixtures';
import {
  ContentPackService,
  contentPackHash,
} from '../packages/application/src/content-pack-service';
import type { StudioPersistence } from '../packages/domain/src';
import { engineModelFromGraph } from '../packages/application/src/studio-graph';
import { validateWorldExperience } from '../packages/application/src/world-experience-quality';
import { simulateWorldExperience } from '../packages/application/src/world-experience-simulator';
import { buildStudioExperiencePreview } from '../packages/application/src/studio-experience-preview';
import { findWorldCharacterExample } from '../packages/application/src/world-experience-example';
import { detectQuestionTemplates } from '../packages/application/src/world-experience-quality';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { characterFeasibilityProblem } from '../scripts/gate-7/character-feasibility';

const legacy = canonicalThreeKingdomsRuntime().engineModel;
const dimensions = Object.keys(legacy.characters[0].globalVector);
const model = (values: readonly number[]): EngineModel => ({
  ...legacy,
  test: {
    ...legacy.test,
    questions: [
      {
        questionId: 'q',
        required: true,
        questionWeight: 1,
        options: values.map((effect, index) => ({
          optionId: `o${index}`,
          weights: dimensions.map((dimensionId) => ({ dimensionId, effect })),
        })),
      },
    ],
  },
});
const settings: QuestionPresentationConfig = {
  version: 1,
  actId: 'act-1',
  sceneKind: '测试情境',
  decisionStructure: '连续位置',
  slider: { min: 0, max: 20, step: 1, lowLabel: '低端', highLabel: '高端' },
};

describe('Gate 7 authored Content Packs', () => {
  const service = new ContentPackService({ persistence: {} as StudioPersistence });
  it.runIf(process.env.GATE7_LINEAR_EXPORT === '1')(
    'exports bounded feasibility diagnostics for unresolved identities',
    () => {
      const root = resolve('review/gate-7-world-character-rebuild-mega/feasibility');
      mkdirSync(root, { recursive: true });
      for (const key of GATE7_KEYS) {
        const prior = JSON.parse(
          readFileSync(
            resolve(
              'review/gate-7-world-character-rebuild-mega/simulator',
              `${key}.engine-examples.json`,
            ),
            'utf8',
          ),
        ) as { unresolved: string[] };
        if (prior.unresolved.length)
          writeFileSync(
            resolve(root, `${key}.problem.json`),
            JSON.stringify(
              characterFeasibilityProblem(graphFromGate7Pack(readGate7Pack(key)), prior.unresolved),
            ) + '\n',
          );
      }
    },
    120000,
  );
  it.each(GATE7_KEYS)(
    'validates complete contracts, dimension coverage and deterministic typed scores: %s',
    (key) => {
      const pack = readGate7Pack(key);
      expect(service.validate(pack).valid).toBe(true);
      expect(contentPackHash(pack)).toBe(pack.contentHash);
      const graph = graphFromGate7Pack(pack);
      expect(validateWorldExperience(graph).filter((f) => f.severity === 'blocker')).toEqual([]);
      const engineModel = engineModelFromGraph(graph);
      for (const dimension of Object.keys(engineModel.test.dimensionWeights ?? {})) {
        const count = engineModel.test.questions.filter(
          (q) =>
            new Set(
              q.options.map((o) => o.weights.find((w) => w.dimensionId === dimension)?.effect ?? 0),
            ).size > 1,
        ).length;
        expect(
          count,
          `${key}:${dimension} has no discriminating answer signal`,
        ).toBeGreaterThanOrEqual(2);
      }
      const a = simulateWorldExperience(graph, {
        sampleCount: 32,
        seed: 7828,
        strategy: 'structured_profiles',
      });
      const b = simulateWorldExperience(graph, {
        sampleCount: 32,
        seed: 7828,
        strategy: 'structured_profiles',
      });
      expect(a).toEqual(b);
      for (const counts of Object.values(a.preferenceDistributions))
        expect(Object.values(counts).reduce((sum, n) => sum + n, 0)).toBe(32);
      const [characterId, answers] = Object.entries(a.goldenAnswers)[0];
      const before = JSON.stringify(graph);
      const preview = buildStudioExperiencePreview(graph, characterId, 'unrestricted', answers);
      expect(preview.record.result?.characterId).toBe(characterId);
      expect(preview.record.result?.experience?.rawTopMatches[0].characterId).toBe(characterId);
      expect(preview.record.answers).toHaveLength(pack.questions.length);
      for (const evidence of [
        ...preview.record.result!.experience!.matchEvidence,
        ...preview.record.result!.experience!.contrastEvidence,
      ]) {
        const answer = preview.record.answers.find((a) => a.questionId === evidence.questionId)!;
        expect(evidence.questionPrompt).toBe(answer.presentationSnapshot?.prompt);
        expect(evidence.explanation).toContain(evidence.answerLabel);
        expect(evidence.explanation).toContain(evidence.questionPrompt);
        expect(evidence.explanation).toContain('这题的信号位于');
        expect(evidence.difference).toBeCloseTo(evidence.userValue - evidence.characterValue);
      }
      expect(
        new Set(
          [
            ...preview.record.result!.experience!.matchEvidence,
            ...preview.record.result!.experience!.contrastEvidence,
          ].map((e) => e.questionId),
        ).size,
      ).toBeGreaterThanOrEqual(3);
      expect(JSON.stringify(graph)).toBe(before);
    },
  );
  it('contains 100 independently authored questions and 136 complete profiles while preserving Jianghu identity', () => {
    const packs = GATE7_KEYS.map(readGate7Pack);
    expect(packs.reduce((n, p) => n + p.questions.length, 0)).toBe(100);
    expect(packs.reduce((n, p) => n + p.characters.length, 0)).toBe(136);
    expect(packs.map((p) => p.questions.length)).toEqual([18, 15, 16, 16, 20, 15]);
    expect(new Set(packs.flatMap((p) => p.questions.map((q) => q.prompt))).size).toBe(100);
    expect(packs[3].world.id).toBe('world.honor-of-kings');
    expect(packs.some((p) => p.world.id === 'world.jianghu')).toBe(false);
    expect(packs[3].reuseWorldRevision).toBeUndefined();
  });
  it.runIf(process.env.GATE7_REVIEW_OUTPUT === '1')(
    'records 10k/world real typed simulations and actual Engine-winning character examples',
    () => {
      const root = resolve('review/gate-7-world-character-rebuild-mega/simulator');
      mkdirSync(root, { recursive: true });
      const graphs = GATE7_KEYS.map((key) => graphFromGate7Pack(readGate7Pack(key)));
      const summaries = [];
      for (const [index, graph] of graphs.entries()) {
        const key = GATE7_KEYS[index];
        const simulation = simulateWorldExperience(graph, {
          sampleCount: 10_000,
          seed: 20260828,
          strategy: 'structured_profiles',
        });
        writeFileSync(
          resolve(root, `${key}.simulation.json`),
          JSON.stringify(simulation, null, 2) + '\n',
        );
        const examples = { ...simulation.goldenAnswers };
        const unresolved = [];
        for (const character of graph.characters) {
          if (!examples[character.id]) {
            const example = findWorldCharacterExample(graph, character.id);
            if (example) examples[character.id] = example;
            else unresolved.push(character.id);
          }
          if (examples[character.id]) {
            const preview = buildStudioExperiencePreview(
              graph,
              character.id,
              'unrestricted',
              examples[character.id],
            );
            expect(preview.record.result?.characterId).toBe(character.id);
          }
        }
        writeFileSync(
          resolve(root, `${key}.engine-examples.json`),
          JSON.stringify(
            {
              testId: graph.test.id,
              examples,
              unresolved,
              method:
                'actual full raw Engine top-1; seeded samples then bounded deterministic search; never forced selection',
            },
            null,
            2,
          ) + '\n',
        );
        const summary = {
          key,
          samples: simulation.sampleCount,
          zeroSampleHits: simulation.unreachableCharacters.length,
          low: simulation.diagnostics.filter((d) => d.code === 'LOW_HIT_RATE').length,
          high: simulation.diagnostics.filter((d) => d.code === 'HIGH_HIT_RATE').length,
          overlap: simulation.diagnostics.filter((d) => d.code === 'CHARACTER_OVERLAP').length,
          unvisitedBranches: simulation.unvisitedBranchVariants,
          actualExamples: Object.keys(examples).length,
          unresolved,
        };
        summaries.push(summary);
        console.info(JSON.stringify(summary));
      }
      writeFileSync(
        resolve(root, 'summary.json'),
        JSON.stringify(
          { summaries, templateFindings: detectQuestionTemplates(graphs), syntheticOnly: true },
          null,
          2,
        ) + '\n',
      );
      expect(
        summaries.every((s) => s.unresolved.length === 0),
        'Unresolved characters must be reviewed and repaired; thresholds remain unchanged',
      ).toBe(true);
    },
    600_000,
  );
});

describe('Gate 7 typed responses keep the existing Engine', () => {
  it('replays legacy single choice with byte-equivalent score evidence', () => {
    const answers = legacy.test.questions.map((q) => ({
      questionId: q.questionId,
      optionId: q.options[0].optionId,
    }));
    const raw = scoreAttempt({
      model: legacy,
      answers,
      testVersion: legacy.test.testVersion,
      modelVersion: legacy.modelVersion,
      topN: legacy.characters.length,
    });
    expect(scoreTypedAttempt(legacy, [], answers).score).toEqual(raw);
  });
  it.each(Array.from({ length: 21 }, (_, i) => i))(
    'retains slider position %i, not a choice bucket',
    (value) => {
      const input = {
        questionId: 'q',
        optionId: typedResponseOptionId('q'),
        response: { type: 'slider' as const, value },
      };
      const output = scoreTypedAttempt(
        model([-10, 10]),
        [{ questionId: 'q', type: 'slider', presentation: settings }],
        [input],
      );
      expect(output.score.globalVector.socialEnergy.normalized).toBeCloseTo(value * 5, 8);
      expect(
        scoreTypedAttempt(
          model([-10, 10]),
          [{ questionId: 'q', type: 'slider', presentation: settings }],
          [input],
        ),
      ).toEqual(output);
    },
  );
  it.each([-1, 21, 0.5, NaN, Infinity])('rejects invalid slider input %s', (value) => {
    expect(() =>
      scoreTypedAttempt(
        model([-10, 10]),
        [{ questionId: 'q', type: 'slider', presentation: settings }],
        [
          {
            questionId: 'q',
            optionId: typedResponseOptionId('q'),
            response: { type: 'slider', value },
          },
        ],
      ),
    ).toThrow();
  });
  it('uses the full ranking permutation and configured multipliers', () => {
    const config = {
      questionId: 'q',
      type: 'ranking',
      presentation: {
        version: 1 as const,
        actId: 'act-1',
        sceneKind: '议事排序',
        decisionStructure: '优先级',
        ranking: { multipliers: [4, 2, 1] },
      },
    };
    const result = (optionIds: string[]) =>
      scoreTypedAttempt(
        model([-8, 0, 10]),
        [config],
        [
          {
            questionId: 'q',
            optionId: typedResponseOptionId('q'),
            response: { type: 'ranking', optionIds },
          },
        ],
      ).score;
    expect(result(['o0', 'o1', 'o2']).globalVector.socialEnergy.normalized).toBeCloseTo(0);
    expect(result(['o2', 'o1', 'o0']).globalVector.socialEnergy.normalized).toBeCloseTo(100);
    expect(result(['o1', 'o0', 'o2']).globalVector.socialEnergy.normalized).toBeGreaterThan(0);
    expect(() => result(['o0', 'o0', 'o1'])).toThrow();
    expect(() => result(['o0', 'o1'])).toThrow();
  });
  it('uses every allocation amount and enforces total, step and ownership', () => {
    const config = {
      questionId: 'q',
      type: 'allocation',
      presentation: {
        version: 1 as const,
        actId: 'act-1',
        sceneKind: '资源调配',
        decisionStructure: '稀缺分配',
        allocation: { total: 10, step: 1, unit: '份' },
      },
    };
    const result = (allocations: Record<string, number>) =>
      scoreTypedAttempt(
        model([-10, 0, 10]),
        [config],
        [
          {
            questionId: 'q',
            optionId: typedResponseOptionId('q'),
            response: { type: 'allocation', allocations },
          },
        ],
      ).score;
    expect(result({ o0: 2, o1: 4, o2: 4 }).globalVector.socialEnergy.normalized).toBeCloseTo(60);
    expect(result({ o0: 2, o1: 3, o2: 5 }).globalVector.socialEnergy.normalized).toBeCloseTo(65);
    for (const allocations of [
      { o0: 1, o1: 1, o2: 1 },
      { o0: -1, o1: 1, o2: 10 },
      { o0: 0.5, o1: 0.5, o2: 9 },
      { o0: 1, o1: 1, foreign: 8 },
    ] as readonly Record<string, number>[])
      expect(() => result(allocations)).toThrow();
  });
  it.each(['single-choice', 'binary', 'image-choice'] as const)(
    'uses original option weights for %s',
    (type) => {
      const output = scoreTypedAttempt(
        model([-10, 10]),
        [{ questionId: 'q', type }],
        [{ questionId: 'q', optionId: 'o1', response: { type, optionId: 'o1' } }],
      );
      expect(output.score.globalVector.socialEnergy.normalized).toBe(100);
    },
  );
});

describe('Gate 7 explicit preference selection', () => {
  const score = scoreTypedAttempt(
    model([-10, 10]),
    [],
    [{ questionId: 'q', optionId: 'o1' }],
  ).score;
  const profiles = score.topMatches.map(
    (match, index) =>
      ({
        characterId: match.characterId,
        genderPresentation: index % 2 ? 'female' : 'male',
        genderPreferenceEligibility: [index % 2 ? 'preferFemale' : 'preferMale'],
      }) as Pick<
        CharacterProfile,
        'characterId' | 'genderPresentation' | 'genderPreferenceEligibility'
      >,
  );
  it('selects after raw ranking without mutating distances or vectors', () => {
    const before = JSON.stringify(score);
    expect(
      selectPreferredCharacter(score.topMatches, profiles, 'unrestricted', 'enabled', 6)
        .selectedRawRank,
    ).toBe(1);
    expect(
      selectPreferredCharacter(score.topMatches, profiles, 'preferMale', 'enabled', 6)
        .selectedRawRank,
    ).toBe(1);
    expect(
      selectPreferredCharacter(score.topMatches, profiles, 'preferFemale', 'enabled', 6)
        .selectedRawRank,
    ).toBe(2);
    expect(JSON.stringify(score)).toBe(before);
  });
  it('does not invent gender for mythical beings and records an explicit fallback', () => {
    expect(
      selectPreferredCharacter(score.topMatches, profiles, 'preferFemale', 'notApplicable', 6)
        .selectedRawRank,
    ).toBe(1);
    const fallback = selectPreferredCharacter(score.topMatches, [], 'preferFemale', 'enabled', 6);
    expect(fallback.selectedRawRank).toBe(1);
    expect(fallback.diagnostics.length).toBeGreaterThan(0);
  });
  it('rejects inferred or free-form gender preferences', () => {
    expect(genderPreferenceSchema.safeParse('guessedFemale').success).toBe(false);
  });
});

describe('Gate 7 deterministic branching and schema', () => {
  const branch: QuestionPresentationConfig = {
    version: 1,
    actId: 'night',
    sceneKind: '水塔',
    decisionStructure: '连锁后果',
    branch: {
      effects: [{ optionId: 'share', delta: { water: -2, trust: 3 } }],
      variants: [
        {
          id: 'trust',
          when: [{ key: 'trust', operator: 'gte', value: 3 }],
          prompt: '邻居送来净水',
          context: '此前的互助得到了回应。',
        },
      ],
    },
  };
  const question = {
    id: 'q',
    prompt: '独自检查水塔',
    context: '没有其他消息。',
    presentation: branch,
  };
  it('persists re-playable states independent of refresh or wall-clock time', () => {
    const initial = { water: 5, trust: 0 };
    const after = advanceBranchState(branch, { type: 'binary', optionId: 'share' }, initial);
    expect(initial).toEqual({ water: 5, trust: 0 });
    expect(after).toEqual({ water: 3, trust: 3 });
    expect(presentQuestion(question, after).variantId).toBe('trust');
    expect(presentQuestion(question, JSON.parse(JSON.stringify(after)))).toEqual(
      presentQuestion(question, after),
    );
    expect(presentQuestion(question, initial).variantId).toBe('base');
  });
  it('describes the inclusive four-unit Afterlight Q8 boundary in revision two', () => {
    const pack = readGate7Pack('afterlight');
    const q8 = pack.questions[7];
    for (const water of [3, 4]) {
      const shown = presentQuestion(q8, { water, trust: 5, power: 2, order: 2 });
      expect(shown.variantId).toBe('water-short');
      expect(shown.prompt).toBe('储水只剩四格或更少，延迟的取水队该先向谁说明情况？');
    }
    expect(presentQuestion(q8, { water: 5, trust: 5, power: 2, order: 2 }).variantId).toBe('base');
    expect(pack.test.experience?.contentVersion).toBe('gate7.afterlight.v2');
  });
  it('rejects unknown resources, invalid rank config and incomplete world specs', () => {
    expect(() => advanceBranchState(branch, { type: 'binary', optionId: 'share' }, {})).toThrow(
      'UNKNOWN_BRANCH_RESOURCE',
    );
    expect(
      questionPresentationSchema.safeParse({ ...settings, slider: { ...settings.slider, max: 0 } })
        .success,
    ).toBe(false);
    expect(worldExperienceSchema.safeParse({ questionCount: 12 }).success).toBe(false);
  });
  it('accepts all six structured response shapes and refuses arbitrary extra fields', () => {
    for (const response of [
      { type: 'single-choice', optionId: 'a' },
      { type: 'binary', optionId: 'b' },
      { type: 'image-choice', optionId: 'c' },
      { type: 'slider', value: 3 },
      { type: 'ranking', optionIds: ['a', 'b'] },
      { type: 'allocation', allocations: { a: 1, b: 3 } },
    ])
      expect(typedResponseSchema.safeParse(response).success).toBe(true);
    expect(
      typedResponseSchema.safeParse({ type: 'binary', optionId: 'a', gender: 'female' }).success,
    ).toBe(false);
  });
});
