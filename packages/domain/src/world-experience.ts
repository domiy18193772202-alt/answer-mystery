/** Versioned content contracts. These fields are optional on legacy publications. */
export const PLAYABLE_QUESTION_TYPES = [
  'single-choice',
  'binary',
  'image-choice',
  'slider',
  'ranking',
  'allocation',
] as const;
export type PlayableQuestionType = (typeof PLAYABLE_QUESTION_TYPES)[number];
export const GENDER_PREFERENCES = ['unrestricted', 'preferMale', 'preferFemale'] as const;
export type GenderPreference = (typeof GENDER_PREFERENCES)[number];

export interface WorldRevealThemeConfig {
  readonly version: 1;
  readonly id: string;
  readonly motif: 'scroll' | 'atlas' | 'pilgrimage' | 'tactical' | 'signal' | 'oracle';
  readonly opening: string;
  readonly phases: readonly string[];
  readonly durationMs: number;
  readonly accent: string;
  readonly secondary: string;
  readonly background: string;
}

export interface WorldExperienceSpec {
  readonly schemaVersion: 1;
  readonly worldId: string;
  readonly thesis: string;
  readonly acts: readonly {
    readonly id: string;
    readonly title: string;
    readonly introduction: string;
    readonly startQuestion: number;
    readonly endQuestion: number;
  }[];
  readonly questionCount: number;
  readonly questionTypeMix: Readonly<Partial<Record<PlayableQuestionType, number>>>;
  readonly localDimensions: readonly string[];
  readonly scenarioGrammar: readonly string[];
  readonly shareCardLanguage: string;
  readonly genderPreferenceMode: 'enabled' | 'notApplicable';
  readonly minPreferredGenderCandidates: number;
  readonly initialBranchState: Readonly<Record<string, number>>;
  readonly reveal: WorldRevealThemeConfig;
  readonly contentVersion: string;
  readonly predecessorTestId?: string;
}

export interface BranchCondition {
  readonly key: string;
  readonly operator: 'gte' | 'lte' | 'eq';
  readonly value: number;
}

export interface QuestionPresentationConfig {
  readonly version: 1;
  readonly actId: string;
  readonly sceneKind: string;
  readonly decisionStructure: string;
  readonly slider?: {
    readonly min: number;
    readonly max: number;
    readonly step: number;
    readonly lowLabel: string;
    readonly highLabel: string;
  };
  readonly ranking?: { readonly multipliers: readonly number[] };
  readonly allocation?: { readonly total: number; readonly step: number; readonly unit: string };
  readonly branch?: {
    readonly effects: readonly {
      readonly optionId: string;
      readonly delta: Readonly<Record<string, number>>;
    }[];
    readonly variants: readonly {
      readonly id: string;
      readonly when: readonly BranchCondition[];
      readonly prompt: string;
      readonly context: string;
    }[];
  };
}

export type TypedResponse =
  | { readonly type: 'single-choice' | 'binary' | 'image-choice'; readonly optionId: string }
  | { readonly type: 'slider'; readonly value: number }
  | { readonly type: 'ranking'; readonly optionIds: readonly string[] }
  | { readonly type: 'allocation'; readonly allocations: Readonly<Record<string, number>> };

export interface QuestionPresentationSnapshot {
  readonly schemaVersion: 1;
  readonly testVersion: string;
  readonly questionId: string;
  readonly variantId: string;
  readonly prompt: string;
  readonly context: string;
  readonly stateBefore: Readonly<Record<string, number>>;
  readonly stateAfter: Readonly<Record<string, number>>;
}

export function branchConditionMatches(
  condition: BranchCondition,
  state: Readonly<Record<string, number>>,
): boolean {
  const value = state[condition.key];
  if (value === undefined) return false;
  return condition.operator === 'eq'
    ? value === condition.value
    : condition.operator === 'gte'
      ? value >= condition.value
      : value <= condition.value;
}

/** Ordered variants use first-match semantics, pinned in the question publication. */
export function presentQuestion(
  question: {
    readonly id: string;
    readonly prompt: string;
    readonly context: string;
    readonly presentation?: QuestionPresentationConfig | null;
  },
  state: Readonly<Record<string, number>>,
): { variantId: string; prompt: string; context: string } {
  const variant = question.presentation?.branch?.variants.find((candidate) =>
    candidate.when.every((condition) => branchConditionMatches(condition, state)),
  );
  return {
    variantId: variant?.id ?? 'base',
    prompt: variant?.prompt ?? question.prompt,
    context: variant?.context ?? question.context,
  };
}

export function advanceBranchState(
  config: QuestionPresentationConfig | null | undefined,
  response: TypedResponse,
  state: Readonly<Record<string, number>>,
): Readonly<Record<string, number>> {
  const next = { ...state };
  if ('optionId' in response) {
    for (const effect of config?.branch?.effects ?? []) {
      if (effect.optionId !== response.optionId) continue;
      for (const [key, delta] of Object.entries(effect.delta)) {
        if (next[key] === undefined) throw new Error(`UNKNOWN_BRANCH_RESOURCE:${key}`);
        next[key] += delta;
        if (!Number.isFinite(next[key])) throw new Error('INVALID_BRANCH_RESOURCE');
      }
    }
  }
  return next;
}
