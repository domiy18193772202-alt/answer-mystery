import { describe, expect, it } from 'vitest';
import {
  ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS,
  THREE_KINGDOMS_LOCAL_DIMENSIONS,
  THREE_KINGDOMS_V1_CANDIDATE,
  type ThreeKingdomsQuestion,
} from '../packages/domain/src/three-kingdoms';
import {
  GLOBAL_DIMENSION_IDS,
  scoreAttempt,
  simulateModel,
  validateModel,
} from '../packages/personality-engine/src/index';
import {
  answersForOptionIds,
  GATE_3A_ENGINE_MODEL,
  GATE_3A_GOLDEN_PROFILES,
  GATE_3A_SIMULATION_SAMPLE_COUNT,
  GATE_3A_SIMULATION_SEED,
} from './gate-3a-three-kingdoms-helpers';

const EXPECTED_CHARACTER_IDS = [
  'zhuge-liang',
  'cao-cao',
  'liu-bei',
  'sun-quan',
  'zhou-yu',
  'guo-jia',
  'sima-yi',
  'zhao-yun',
  'guan-yu',
  'zhang-fei',
  'lv-bu',
  'xun-yu',
] as const;

function expectFiniteNumbers(value: unknown, path = 'result'): void {
  if (typeof value === 'number') {
    expect(Number.isFinite(value), `${path} must be finite`).toBe(true);
    return;
  }
  if (Array.isArray(value)) {
    value.forEach((entry, index) => expectFiniteNumbers(entry, `${path}[${index}]`));
    return;
  }
  if (typeof value === 'object' && value !== null) {
    for (const [key, entry] of Object.entries(value)) {
      expectFiniteNumbers(entry, `${path}.${key}`);
    }
  }
}

function measurementCounts(): Map<string, number> {
  const counts = new Map<string, number>();
  const questions: readonly ThreeKingdomsQuestion[] = THREE_KINGDOMS_V1_CANDIDATE.test.questions;
  for (const question of questions) {
    const referencedDimensions = new Set(
      question.options.flatMap((option) => option.effects.map((effect) => effect.dimensionId)),
    );
    for (const dimensionId of referencedDimensions) {
      const effects = question.options.map(
        (option) =>
          option.effects.find((effect) => effect.dimensionId === dimensionId)?.effect ?? 0,
      );
      if (question.questionWeight > 0 && Math.max(...effects) > Math.min(...effects)) {
        counts.set(dimensionId, (counts.get(dimensionId) ?? 0) + 1);
      }
    }
  }
  return counts;
}

function scoreProfile(optionIds: readonly string[], topN = 3) {
  return scoreAttempt({
    model: GATE_3A_ENGINE_MODEL,
    answers: answersForOptionIds(optionIds),
    testVersion: THREE_KINGDOMS_V1_CANDIDATE.versions.testVersion,
    modelVersion: THREE_KINGDOMS_V1_CANDIDATE.versions.modelVersion,
    topN,
  });
}

describe('Gate 3A Three Kingdoms formal content and model candidate', () => {
  it('holds the locked content cardinality, IDs, and independent versions', () => {
    const candidate = THREE_KINGDOMS_V1_CANDIDATE;
    const questionIds = candidate.test.questions.map((question) => question.questionId);
    const characterIds = candidate.characters.map((entry) => entry.characterId);
    const versionValues = Object.values(candidate.versions);

    expect(candidate.status).toBe('CANDIDATE_FOR_HUMAN_CONTENT_MODEL_REVIEW');
    expect(candidate.world.displayName).toBe('三国秘境');
    expect(candidate.test.displayName).toBe('你在三国会是谁？');
    expect(candidate.test.questions).toHaveLength(12);
    expect(
      candidate.test.questions.reduce((total, question) => total + question.options.length, 0),
    ).toBe(48);
    expect(candidate.characters).toHaveLength(12);
    expect(new Set(questionIds).size).toBe(12);
    expect(characterIds).toEqual(EXPECTED_CHARACTER_IDS);
    expect(new Set(characterIds).size).toBe(12);
    expect(versionValues.every((value) => value.length > 0)).toBe(true);
    expect(new Set(versionValues).size).toBe(versionValues.length);

    for (const question of candidate.test.questions) {
      expect(question.required).toBe(true);
      expect(question.options).toHaveLength(4);
      expect(new Set(question.options.map((option) => option.optionId)).size).toBe(4);
      expect(question.scene.length).toBeGreaterThan(20);
      expect(question.prompt.length).toBeGreaterThan(5);
      expect(question.questionWeight).toBeGreaterThanOrEqual(0.8);
      expect(question.questionWeight).toBeLessThanOrEqual(1.4);
    }
  });

  it('uses exactly eight global and two local dimensions with finite restrained effects', () => {
    const expectedDimensions = new Set([
      ...ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS,
      ...THREE_KINGDOMS_LOCAL_DIMENSIONS.map((dimension) => dimension.id),
    ]);

    expect(ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS).toEqual(GLOBAL_DIMENSION_IDS);
    expect(ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS).toHaveLength(8);
    expect(THREE_KINGDOMS_LOCAL_DIMENSIONS.map((dimension) => dimension.id)).toEqual([
      'strategyVsForce',
      'benevolenceVsUtility',
    ]);

    for (const question of THREE_KINGDOMS_V1_CANDIDATE.test.questions) {
      for (const option of question.options) {
        expect(option.effects.length).toBeGreaterThanOrEqual(2);
        expect(option.effects.length).toBeLessThanOrEqual(4);
        expect(new Set(option.effects.map((effect) => effect.dimensionId)).size).toBe(
          option.effects.length,
        );
        for (const effect of option.effects) {
          expect(expectedDimensions.has(effect.dimensionId)).toBe(true);
          expect(Number.isFinite(effect.effect)).toBe(true);
          expect(Math.abs(effect.effect)).toBeGreaterThanOrEqual(4);
          expect(Math.abs(effect.effect)).toBeLessThanOrEqual(24);
        }
      }
    }
  });

  it('locks the revised Q07 balanced copy and the Q06 risk-based effect semantics', () => {
    const questions: readonly ThreeKingdomsQuestion[] = THREE_KINGDOMS_V1_CANDIDATE.test.questions;
    const q06 = questions.find((question) => question.questionId === 'tk-v1-q06-unfamiliar-talent');
    const q07 = questions.find((question) => question.questionId === 'tk-v1-q07-besieged-pass');

    expect(q07?.options[0].text).toBe('趁夜集中精锐，猛攻敌军尚未合拢的侧翼，强行突围。');
    expect(q07?.options[0].text).not.toContain('最强处');
    expect(
      q06?.options.map(
        (option) => option.effects.find((effect) => effect.dimensionId === 'risk')?.effect,
      ),
    ).toEqual([-6, 18, -10, -18]);
    for (const option of q06?.options ?? []) {
      expect(option.effects.some((effect) => effect.dimensionId === 'risk')).toBe(true);
      expect(option.effects.some((effect) => effect.dimensionId === 'benevolenceVsUtility')).toBe(
        false,
      );
    }
  });

  it('truly measures every global and local dimension in at least three questions', () => {
    const counts = measurementCounts();
    for (const dimensionId of [
      ...ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS,
      ...THREE_KINGDOMS_LOCAL_DIMENSIONS.map((dimension) => dimension.id),
    ]) {
      expect(counts.get(dimensionId), dimensionId).toBeGreaterThanOrEqual(3);
    }
  });

  it('converts at the test boundary into a valid Gate 2 model and scores a full attempt', () => {
    const validation = validateModel(GATE_3A_ENGINE_MODEL);
    expect(validation).toEqual({ valid: true, issues: [] });

    const result = scoreProfile(
      THREE_KINGDOMS_V1_CANDIDATE.test.questions.map((question) => question.options[0].optionId),
      5,
    );
    expect(result.finalCharacterId.length).toBeGreaterThan(0);
    expect(result.topMatches).toHaveLength(5);
    expect(result.matchVector).toHaveLength(10);
    expectFiniteNumbers(result);
  });

  it('returns deep-equal scoring and lexical-stable TOP N for identical inputs', () => {
    const optionIds = GATE_3A_GOLDEN_PROFILES[0].optionIds;
    const first = scoreProfile(optionIds);
    const second = scoreProfile(optionIds);

    expect(second).toEqual(first);
    expect(first.topMatches).toHaveLength(3);
    expect(new Set(first.topMatches.map((match) => match.characterId)).size).toBe(3);
  });

  it('keeps a fixed 50k simulation deterministic, finite, and reaches all twelve characters', () => {
    const input = {
      model: GATE_3A_ENGINE_MODEL,
      sampleCount: GATE_3A_SIMULATION_SAMPLE_COUNT,
      seed: GATE_3A_SIMULATION_SEED,
      strategy: 'balanced-random' as const,
    };
    const first = simulateModel(input);
    const second = simulateModel(input);

    expect(second).toEqual(first);
    expectFiniteNumbers(first);
    expect(first.unreachableCharacters).toEqual([]);
    expect(first.distribution).toHaveLength(12);
    expect(first.distribution.every((entry) => entry.count > 0)).toBe(true);
    expect(first.distribution.reduce((total, entry) => total + entry.count, 0)).toBe(
      GATE_3A_SIMULATION_SAMPLE_COUNT,
    );
    expect(Math.max(...first.distribution.map((entry) => entry.rate))).toBeLessThanOrEqual(0.3);
    expect(first.diagnostics.filter((entry) => entry.code === 'LOW_HIT_RATE')).toEqual([]);
    expect(first.diagnostics.filter((entry) => entry.code === 'HIGH_HIT_RATE')).toEqual([]);
    expect(first.diagnostics.filter((entry) => entry.code === 'CHARACTER_OVERLAP')).toEqual([]);
    const reviewedPairIds = new Set([
      'guan-yu\u0000zhao-yun',
      'xun-yu\u0000zhuge-liang',
      'sun-quan\u0000zhou-yu',
    ]);
    console.info(
      `GATE_3A_SIMULATION_REPORT=${JSON.stringify({
        sampleCount: first.sampleCount,
        seed: first.seed,
        distribution: first.distribution,
        diagnostics: first.diagnostics,
        closestPairs: [...first.characterPairDistances]
          .sort((left, right) => left.distance - right.distance)
          .slice(0, 6),
        reviewedPairs: first.characterPairDistances.filter((pair) =>
          reviewedPairIds.has(`${pair.characterA}\u0000${pair.characterB}`),
        ),
      })}`,
    );
  }, 60_000);

  it('has complete unique character vectors and exact free-result content cardinality', () => {
    const vectorKeys = new Set<string>();
    for (const candidate of THREE_KINGDOMS_V1_CANDIDATE.characters) {
      expect(candidate.modelVersion).toBe(THREE_KINGDOMS_V1_CANDIDATE.versions.modelVersion);
      expect(Object.keys(candidate.globalVector).sort()).toEqual(
        [...ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS].sort(),
      );
      expect(Object.keys(candidate.localVector).sort()).toEqual([
        'benevolenceVsUtility',
        'strategyVsForce',
      ]);
      for (const value of [
        ...Object.values(candidate.globalVector),
        ...Object.values(candidate.localVector),
      ]) {
        expect(Number.isFinite(value)).toBe(true);
        expect(value).toBeGreaterThanOrEqual(0);
        expect(value).toBeLessThanOrEqual(100);
      }
      const vectorKey = JSON.stringify([candidate.globalVector, candidate.localVector]);
      expect(vectorKeys.has(vectorKey)).toBe(false);
      vectorKeys.add(vectorKey);

      expect(candidate.basicResult.fourKeywords).toHaveLength(4);
      expect(new Set(candidate.basicResult.fourKeywords).size).toBe(4);
      expect(candidate.basicResult.threeReasons).toHaveLength(3);
      expect(candidate.basicResult.oneLineResult.length).toBeGreaterThan(10);
      expect(Object.values(candidate.modelRationale).every((entry) => entry.length > 10)).toBe(
        true,
      );
    }
  });

  it('gives every character one deterministic human-readable signature with intended TOP 1', () => {
    expect(GATE_3A_GOLDEN_PROFILES).toHaveLength(12);
    expect(GATE_3A_GOLDEN_PROFILES.map((profile) => profile.intendedCharacterId)).toEqual(
      EXPECTED_CHARACTER_IDS,
    );
    expect(
      new Set(GATE_3A_GOLDEN_PROFILES.map((profile) => profile.intendedCharacterId)).size,
    ).toBe(12);
    const report = GATE_3A_GOLDEN_PROFILES.map((profile) => {
      expect(profile.optionIds).toHaveLength(12);
      const result = scoreProfile(profile.optionIds);
      const repeated = scoreProfile(profile.optionIds);
      expectFiniteNumbers(result);
      expect(repeated.topMatches).toEqual(result.topMatches);
      const margin = result.topMatches[0].similarity - result.topMatches[1].similarity;
      expect(Number.isFinite(margin)).toBe(true);
      return {
        profileId: profile.profileId,
        intendedCharacterId: profile.intendedCharacterId,
        label: profile.label,
        intent: profile.intent,
        answers: profile.optionIds,
        normalizedVector: Object.fromEntries(
          result.matchVector.map((entry) => [entry.dimensionId, entry.value]),
        ),
        top3: result.topMatches.map((match) => ({
          characterId: match.characterId,
          similarity: match.similarity,
        })),
        top1Top2Margin: margin,
      };
    });

    expect(report).toHaveLength(12);
    console.info(`GATE_3A_GOLDEN_REPORT=${JSON.stringify(report)}`);
    for (const profile of report) {
      expect(profile.top3[0].characterId, profile.profileId).toBe(profile.intendedCharacterId);
    }
  });

  it('keeps product copy safe and formal content distinct from the Gate 2 demo fixture', () => {
    const visibleCopy = JSON.stringify(THREE_KINGDOMS_V1_CANDIDATE);
    const prohibitedClaims = [
      '这就是真实的你',
      '科学证明你就是',
      '心理学证明',
      '心理疾病',
      '你的命运是',
      '你注定',
    ];

    expect(THREE_KINGDOMS_V1_CANDIDATE.versions.testId).not.toBe('engine-fixture-three-kingdoms');
    expect(THREE_KINGDOMS_V1_CANDIDATE.versions.modelVersion).not.toContain('gate2-demo');
    expect(
      THREE_KINGDOMS_V1_CANDIDATE.test.questions.every(
        (question) => !question.questionId.startsWith('sanguo-q'),
      ),
    ).toBe(true);
    for (const claim of prohibitedClaims) {
      expect(visibleCopy).not.toContain(claim);
    }
  });
});
