import type {
  PlayableQuestionType,
  QuestionPresentationConfig,
  TypedResponse,
} from '@answer-mystery/domain';
import type {
  AnswerInput,
  EngineModel,
  OptionDefinition,
  QuestionDefinition,
  ScoreResult,
} from './types';
import { scoreAttempt } from './engine';

export interface TypedQuestionConfig {
  readonly questionId: string;
  readonly type: string;
  readonly presentation?: QuestionPresentationConfig | null;
}
export interface TypedAnswerInput extends AnswerInput {
  readonly response?: TypedResponse | null;
}
export interface ResponseContribution {
  readonly questionId: string;
  readonly response: TypedResponse;
  readonly effects: Readonly<Record<string, number>>;
  readonly questionWeight: number;
}
const compare = (a: string, b: string) => (a === b ? 0 : a < b ? -1 : 1);
const invalid = (reason: string): never => {
  throw new Error(`INVALID_TYPED_RESPONSE:${reason}`);
};
export const typedResponseOptionId = (questionId: string): string => `${questionId}:typed-v1`;

export function responseForAnswer(
  config: TypedQuestionConfig,
  answer: TypedAnswerInput,
): TypedResponse {
  if (answer.response) {
    if (answer.response.type !== config.type) invalid('type mismatch');
    if ('optionId' in answer.response && answer.response.optionId !== answer.optionId)
      invalid('choice mismatch');
    if (
      !('optionId' in answer.response) &&
      answer.optionId !== typedResponseOptionId(answer.questionId)
    )
      invalid('typed marker mismatch');
    return answer.response;
  }
  if (!['single-choice', 'binary', 'image-choice'].includes(config.type))
    invalid('missing typed response');
  return {
    type: config.type as 'single-choice' | 'binary' | 'image-choice',
    optionId: answer.optionId,
  };
}

export function questionConfigurationIssues(
  config: TypedQuestionConfig,
  optionIds: readonly string[],
  resources?: ReadonlySet<string>,
): string[] {
  const errors: string[] = [];
  const settings = config.presentation;
  if (config.type === 'binary' && optionIds.length !== 2)
    errors.push('BINARY_REQUIRES_TWO_OPTIONS');
  if (config.type === 'slider' && (!settings?.slider || optionIds.length !== 2))
    errors.push('SLIDER_REQUIRES_TWO_ANCHORS');
  if (
    config.type === 'ranking' &&
    (!settings?.ranking || settings.ranking.multipliers.length !== optionIds.length)
  )
    errors.push('RANKING_MULTIPLIER_COUNT');
  if (config.type === 'allocation' && !settings?.allocation)
    errors.push('ALLOCATION_CONFIG_REQUIRED');
  for (const kind of ['slider', 'ranking', 'allocation'] as const)
    if (settings?.[kind] && config.type !== kind) errors.push('QUESTION_CONFIG_TYPE_MISMATCH');
  const ids = settings?.branch?.variants.map((v) => v.id) ?? [];
  if (new Set(ids).size !== ids.length) errors.push('DUPLICATE_BRANCH_VARIANT');
  for (const effect of settings?.branch?.effects ?? []) {
    if (!optionIds.includes(effect.optionId)) errors.push('UNKNOWN_BRANCH_OPTION');
    if (!['single-choice', 'binary', 'image-choice'].includes(config.type))
      errors.push('BRANCH_EFFECT_REQUIRES_CHOICE');
    if (resources && Object.keys(effect.delta).some((key) => !resources.has(key)))
      errors.push('UNKNOWN_BRANCH_RESOURCE');
  }
  for (const variant of settings?.branch?.variants ?? [])
    if (resources && variant.when.some((condition) => !resources.has(condition.key)))
      errors.push('UNKNOWN_BRANCH_RESOURCE');
  return errors;
}

function adaptedQuestion(
  question: QuestionDefinition,
  config: TypedQuestionConfig,
  answer: TypedAnswerInput,
) {
  const response = responseForAnswer(config, answer);
  const optionIds = question.options.map((o) => o.optionId);
  if (questionConfigurationIssues(config, optionIds).length)
    invalid('invalid question configuration');
  const dimensions = [
    ...new Set(question.options.flatMap((o) => o.weights.map((w) => w.dimensionId))),
  ].sort(compare);
  const effect = (id: string, dimensionId: string) =>
    question.options
      .find((o) => o.optionId === id)
      ?.weights.find((w) => w.dimensionId === dimensionId)?.effect ?? 0;
  let shares: Readonly<Record<string, number>>;
  if ('optionId' in response) {
    if (!optionIds.includes(response.optionId)) invalid('unknown option');
    shares = { [response.optionId]: 1 };
  } else if (response.type === 'slider') {
    const { min, max, step } = config.presentation!.slider!;
    if (
      !Number.isFinite(response.value) ||
      response.value < min ||
      response.value > max ||
      Math.abs((response.value - min) / step - Math.round((response.value - min) / step)) > 1e-8
    )
      invalid('slider range or step');
    const t = (response.value - min) / (max - min);
    shares = { [optionIds[0]]: 1 - t, [optionIds[1]]: t };
  } else if (response.type === 'ranking') {
    if (
      response.optionIds.length !== optionIds.length ||
      new Set(response.optionIds).size !== optionIds.length ||
      response.optionIds.some((id) => !optionIds.includes(id))
    )
      invalid('ranking must be a complete permutation');
    const multipliers = config.presentation!.ranking!.multipliers;
    const total = multipliers.reduce((sum, n) => sum + n, 0);
    shares = Object.fromEntries(
      response.optionIds.map((id, index) => [id, multipliers[index] / total]),
    );
  } else {
    const { total, step } = config.presentation!.allocation!;
    const entries = Object.entries(response.allocations);
    if (
      entries.length !== optionIds.length ||
      entries.some(
        ([id, n]) =>
          !optionIds.includes(id) ||
          !Number.isFinite(n) ||
          n < 0 ||
          !Number.isInteger(n) ||
          n % step !== 0,
      ) ||
      entries.reduce((sum, [, n]) => sum + n, 0) !== total
    )
      invalid('allocation total, step or option');
    shares = Object.fromEntries(entries.map(([id, n]) => [id, n / total]));
  }
  const values = Object.fromEntries(
    dimensions.map((d) => [
      d,
      optionIds.reduce((sum, id) => sum + (shares[id] ?? 0) * effect(id, d), 0),
    ]),
  );
  const contribution: ResponseContribution = {
    questionId: question.questionId,
    response,
    effects: values,
    questionWeight: question.questionWeight ?? 1,
  };
  if ('optionId' in response)
    return {
      question,
      answer: { questionId: answer.questionId, optionId: response.optionId },
      contribution,
    };
  const extrema = dimensions.map((d) => {
    const sorted = optionIds.map((id) => effect(id, d)).sort((a, b) => a - b);
    if (response.type !== 'ranking') return { d, min: sorted[0], max: sorted.at(-1)! };
    const ranks = [...config.presentation!.ranking!.multipliers].sort((a, b) => a - b);
    const total = ranks.reduce((sum, n) => sum + n, 0);
    return {
      d,
      min: sorted.reduce((sum, n, i) => sum + n * ranks[ranks.length - 1 - i], 0) / total,
      max: sorted.reduce((sum, n, i) => sum + n * ranks[i], 0) / total,
    };
  });
  const option = (suffix: string, weights: Readonly<Record<string, number>>): OptionDefinition => ({
    optionId: `${question.questionId}:${suffix}`,
    weights: dimensions.map((dimensionId) => ({ dimensionId, effect: weights[dimensionId] })),
  });
  return {
    question: {
      ...question,
      options: [
        option('typed-min-v1', Object.fromEntries(extrema.map((e) => [e.d, e.min]))),
        option('typed-max-v1', Object.fromEntries(extrema.map((e) => [e.d, e.max]))),
        option('typed-v1', values),
      ],
    },
    answer: { questionId: answer.questionId, optionId: typedResponseOptionId(answer.questionId) },
    contribution,
  };
}

/** Adapts response signals and theoretical bounds, never converts them to an A/B/C/D answer. */
export function adaptTypedAnswers(
  model: EngineModel,
  configs: readonly TypedQuestionConfig[],
  answers: readonly TypedAnswerInput[],
) {
  if (new Set(answers.map((a) => a.questionId)).size !== answers.length)
    invalid('duplicate answers');
  const byId = new Map(answers.map((answer) => [answer.questionId, answer]));
  const configById = new Map(configs.map((config) => [config.questionId, config]));
  const contributions: ResponseContribution[] = [];
  const adaptedAnswers: AnswerInput[] = [];
  for (const answer of answers)
    if (!model.test.questions.some((q) => q.questionId === answer.questionId))
      invalid('unknown question');
  const questions = model.test.questions.map((question) => {
    const answer = byId.get(question.questionId);
    if (!answer) return question;
    const config = configById.get(question.questionId) ?? {
      questionId: question.questionId,
      type: 'single-choice' as PlayableQuestionType,
    };
    const adapted = adaptedQuestion(question, config, answer);
    contributions.push(adapted.contribution);
    adaptedAnswers.push(adapted.answer);
    return adapted.question;
  });
  return {
    model: { ...model, test: { ...model.test, questions } },
    answers: adaptedAnswers,
    contributions,
  };
}

export function scoreTypedAttempt(
  model: EngineModel,
  configs: readonly TypedQuestionConfig[],
  answers: readonly TypedAnswerInput[],
  topN = model.characters.length,
): { score: ScoreResult; contributions: readonly ResponseContribution[] } {
  const adapted = adaptTypedAnswers(model, configs, answers);
  return {
    score: scoreAttempt({
      model: adapted.model,
      answers: adapted.answers,
      testVersion: model.test.testVersion,
      modelVersion: model.modelVersion,
      topN,
    }),
    contributions: adapted.contributions,
  };
}
