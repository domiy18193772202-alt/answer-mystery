import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import {
  orderCompletePublishedThreeKingdomsAnswers,
  THREE_KINGDOMS_ENGINE_MODEL,
} from '../packages/application/src/three-kingdoms';
import { THREE_KINGDOMS_V1_CANDIDATE } from '../packages/domain/src/three-kingdoms';
import {
  rankCharacters,
  scoreAttempt,
  validateModel,
  type AnswerInput,
} from '../packages/personality-engine/src/index';
import {
  FORMAL_THREE_KINGDOMS_CONTENT,
  buildThreeKingdomsAnswerRecord,
} from '../apps/client/app/_lib/three-kingdoms-integration';
import {
  createGuestAttempt,
  guestAnswerForQuestion,
  isCompleteGuestAttempt,
  restoreGuestAttempt,
  serializeGuestAttempt,
  setGuestAttemptQuestion,
  updateGuestAttemptAnswer,
} from '../apps/client/app/_lib/guest-attempt';

const projectRoot = fileURLToPath(new URL('..', import.meta.url));

const ZHUGE_LIANG_SIGNATURE = [
  'tk-v1-q01-a',
  'tk-v1-q02-d',
  'tk-v1-q03-c',
  'tk-v1-q04-a',
  'tk-v1-q05-b',
  'tk-v1-q06-a',
  'tk-v1-q07-b',
  'tk-v1-q08-b',
  'tk-v1-q09-c',
  'tk-v1-q10-d',
  'tk-v1-q11-a',
  'tk-v1-q12-c',
] as const;

const LU_BU_SIGNATURE = [
  'tk-v1-q01-c',
  'tk-v1-q02-c',
  'tk-v1-q03-b',
  'tk-v1-q04-b',
  'tk-v1-q05-c',
  'tk-v1-q06-b',
  'tk-v1-q07-a',
  'tk-v1-q08-c',
  'tk-v1-q09-b',
  'tk-v1-q10-a',
  'tk-v1-q11-c',
  'tk-v1-q12-b',
] as const;

function answersFor(optionIds: readonly string[]): readonly AnswerInput[] {
  return THREE_KINGDOMS_V1_CANDIDATE.test.questions.map((question, index) => ({
    questionId: question.questionId,
    optionId: optionIds[index],
  }));
}

function calculateThreeKingdomsResult(answers: readonly AnswerInput[]) {
  const orderedAnswers = orderCompletePublishedThreeKingdomsAnswers(answers);
  if (!orderedAnswers) return null;

  const score = scoreAttempt({
    model: THREE_KINGDOMS_ENGINE_MODEL,
    answers: orderedAnswers,
    testVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.testVersion,
    modelVersion: FORMAL_THREE_KINGDOMS_CONTENT.versions.modelVersion,
    topN: 5,
  });
  const top1 = rankCharacters({
    model: THREE_KINGDOMS_ENGINE_MODEL,
    vector: { globalVector: score.globalVector, localVector: score.localVector },
    topN: 5,
  })[0];
  const candidate = FORMAL_THREE_KINGDOMS_CONTENT.characters.find(
    (character) => character.characterId === top1?.characterId,
  );
  if (!top1 || !candidate || score.finalCharacterId !== top1.characterId) return null;

  return {
    characterId: top1.characterId,
    displayName: candidate.displayName,
    similarity: top1.similarity,
    displaySimilarity: Math.round(top1.similarity * 10) / 10,
    fourKeywords: candidate.basicResult.fourKeywords,
    oneLineResult: candidate.basicResult.oneLineResult,
    threeReasons: candidate.basicResult.threeReasons,
  };
}

describe('Gate 3B local guest quiz integration', () => {
  it('uses the formal Gate 3A source and adapts it into a valid Gate 2 model', () => {
    expect(FORMAL_THREE_KINGDOMS_CONTENT).toEqual(THREE_KINGDOMS_V1_CANDIDATE);
    expect(FORMAL_THREE_KINGDOMS_CONTENT.test.questions).toHaveLength(12);
    expect(
      FORMAL_THREE_KINGDOMS_CONTENT.test.questions.reduce(
        (total, question) => total + question.options.length,
        0,
      ),
    ).toBe(48);
    expect(validateModel(THREE_KINGDOMS_ENGINE_MODEL)).toEqual({ valid: true, issues: [] });
  });

  it('scores complete formal attempts and maps the Engine TOP 1 to free result content', () => {
    const answers = answersFor(ZHUGE_LIANG_SIGNATURE);
    const result = calculateThreeKingdomsResult(answers);
    const candidate = THREE_KINGDOMS_V1_CANDIDATE.characters.find(
      (character) => character.characterId === 'zhuge-liang',
    );

    expect(result).not.toBeNull();
    expect(result?.characterId).toBe('zhuge-liang');
    expect(result?.displayName).toBe(candidate?.displayName);
    expect(result?.fourKeywords).toEqual(candidate?.basicResult.fourKeywords);
    expect(result?.oneLineResult).toBe(candidate?.basicResult.oneLineResult);
    expect(result?.threeReasons).toEqual(candidate?.basicResult.threeReasons);
    expect(result?.similarity).toBeCloseTo(85.52328176022624, 10);
    expect(result?.displaySimilarity).toBe(85.5);
  });

  it('keeps two distinct locked signatures deterministic without production character shortcuts', () => {
    const zhugeAnswers = answersFor(ZHUGE_LIANG_SIGNATURE);
    const luBuAnswers = answersFor(LU_BU_SIGNATURE);

    expect(calculateThreeKingdomsResult(zhugeAnswers)).toEqual(
      calculateThreeKingdomsResult(zhugeAnswers),
    );
    expect(calculateThreeKingdomsResult(luBuAnswers)).toEqual(
      calculateThreeKingdomsResult(luBuAnswers),
    );
    expect(calculateThreeKingdomsResult(zhugeAnswers)?.characterId).toBe('zhuge-liang');
    expect(calculateThreeKingdomsResult(luBuAnswers)?.characterId).toBe('lv-bu');
  });

  it('rejects incomplete, unknown, and question-option-mismatched answer sets', () => {
    const valid = answersFor(ZHUGE_LIANG_SIGNATURE);
    const mismatched = [...valid];
    mismatched[0] = { ...mismatched[0], optionId: valid[1].optionId };

    expect(calculateThreeKingdomsResult(valid.slice(0, 11))).toBeNull();
    expect(
      calculateThreeKingdomsResult([
        ...valid.slice(0, 11),
        { questionId: 'unknown-question', optionId: 'unknown-option' },
      ]),
    ).toBeNull();
    expect(calculateThreeKingdomsResult(mismatched)).toBeNull();
  });

  it('replaces a repeated answer and preserves the latest valid selection through serialization', () => {
    const question = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[0];
    const first = updateGuestAttemptAnswer(
      createGuestAttempt(),
      question.questionId,
      question.options[0].optionId,
    );
    const latest = first
      ? updateGuestAttemptAnswer(first, question.questionId, question.options[2].optionId)
      : null;
    const advanced = latest ? setGuestAttemptQuestion(latest, 5) : null;
    const restored = restoreGuestAttempt(advanced ? serializeGuestAttempt(advanced) : null);

    expect(restored).not.toBeNull();
    expect(restored?.answers).toHaveLength(1);
    expect(restored?.currentQuestionIndex).toBe(5);
    expect(guestAnswerForQuestion(restored?.answers ?? [], question.questionId)?.optionId).toBe(
      question.options[2].optionId,
    );
    expect(isCompleteGuestAttempt(restored ?? createGuestAttempt())).toBe(false);
    expect(serializeGuestAttempt(restored ?? createGuestAttempt())).not.toMatch(
      /similarity|finalCharacter|matchScore/,
    );
  });

  it('fails safely for invalid updates, corrupt state, and incompatible test versions', () => {
    const attempt = createGuestAttempt();
    const firstQuestion = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[0];
    const secondQuestion = FORMAL_THREE_KINGDOMS_CONTENT.test.questions[1];

    expect(updateGuestAttemptAnswer(attempt, 'unknown-question', 'unknown-option')).toBeNull();
    expect(
      updateGuestAttemptAnswer(
        attempt,
        firstQuestion.questionId,
        secondQuestion.options[0].optionId,
      ),
    ).toBeNull();
    expect(setGuestAttemptQuestion(attempt, 12)).toBeNull();
    expect(restoreGuestAttempt('{not-json')).toBeNull();
    expect(
      restoreGuestAttempt(
        JSON.stringify({
          ...attempt,
          testVersion: 'three-kingdoms-test-v0-obsolete',
        }),
      ),
    ).toBeNull();
  });

  it('builds the visible record from formal question and option copy', () => {
    const answers = answersFor(LU_BU_SIGNATURE);
    const record = buildThreeKingdomsAnswerRecord(answers);

    expect(record).toHaveLength(12);
    for (const [index, item] of record.entries()) {
      const question = THREE_KINGDOMS_V1_CANDIDATE.test.questions[index];
      const option = question.options.find(
        (candidate) => candidate.optionId === answers[index].optionId,
      );
      expect(item).toEqual({
        questionId: question.questionId,
        question: question.prompt,
        code: option?.optionId.slice(-1).toUpperCase(),
        option: option?.text,
      });
    }
  });

  it('keeps the real route free of the four-question fixture and hardcoded result selection', () => {
    const prototype = readFileSync(join(projectRoot, 'apps/client/app/prototype.tsx'), 'utf8');
    const testScreens = readFileSync(
      join(projectRoot, 'apps/client/app/_components/test/test-screens.tsx'),
      'utf8',
    );
    const resultScreens = readFileSync(
      join(projectRoot, 'apps/client/app/_components/result/result-screens.tsx'),
      'utf8',
    );
    const realResultScreens = resultScreens.slice(
      0,
      resultScreens.indexOf('export function ShareScreen'),
    );
    const integration = readFileSync(
      join(projectRoot, 'apps/client/app/_lib/three-kingdoms-integration.ts'),
      'utf8',
    );
    const attemptHook = readFileSync(
      join(projectRoot, 'apps/client/app/_lib/use-three-kingdoms-guest-attempt.ts'),
      'utf8',
    );

    expect(prototype).not.toContain("from './answer-record'");
    expect(testScreens).not.toContain('answer-record');
    expect(prototype).toContain('ready={quiz.ready}');
    expect(testScreens).toContain('disabled={!ready || starting}');
    expect(attemptHook).toContain('if (cancelled) return');
    expect(prototype).not.toMatch(/诸葛亮|87%|Math\.random/);
    expect(realResultScreens).not.toMatch(/诸葛亮|87%/);
    expect(integration).toContain("from '@answer-mystery/application/three-kingdoms'");
    expect(integration).not.toContain('scoreAttempt(');
    expect(integration).not.toContain('rankCharacters(');
    expect(integration).not.toContain('Math.random');
  });
});
