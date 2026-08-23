export const ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS = [
  'socialEnergy',
  'exploration',
  'decisionWarmth',
  'structure',
  'risk',
  'dominance',
  'principle',
  'stress',
] as const;

export const THREE_KINGDOMS_LOCAL_DIMENSIONS = [
  { id: 'strategyVsForce', label: '谋略 ↔ 武勇' },
  { id: 'benevolenceVsUtility', label: '仁义 ↔ 功利' },
] as const;

export type AnswerMysteryGlobalDimensionId = (typeof ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS)[number];
export type ThreeKingdomsLocalDimensionId = (typeof THREE_KINGDOMS_LOCAL_DIMENSIONS)[number]['id'];
export type ThreeKingdomsDimensionId =
  AnswerMysteryGlobalDimensionId | ThreeKingdomsLocalDimensionId;

export interface ThreeKingdomsVersionContract {
  readonly worldId: string;
  readonly testId: string;
  readonly testVersion: string;
  readonly modelVersion: string;
  readonly resultTemplateVersion: string;
}

export interface ThreeKingdomsOptionEffect {
  readonly dimensionId: ThreeKingdomsDimensionId;
  readonly effect: number;
}

export interface ThreeKingdomsQuestionOption {
  readonly optionId: string;
  readonly text: string;
  readonly effects: readonly ThreeKingdomsOptionEffect[];
}

export interface ThreeKingdomsQuestion {
  readonly questionId: string;
  readonly scene: string;
  readonly prompt: string;
  readonly required: true;
  readonly questionWeight: number;
  readonly options: readonly [
    ThreeKingdomsQuestionOption,
    ThreeKingdomsQuestionOption,
    ThreeKingdomsQuestionOption,
    ThreeKingdomsQuestionOption,
  ];
}

export interface ThreeKingdomsCharacterRationale {
  readonly structure: string;
  readonly risk: string;
  readonly dominance: string;
  readonly strategyVsForce: string;
  readonly benevolenceVsUtility: string;
}

export interface ThreeKingdomsBasicResultContent {
  readonly fourKeywords: readonly [string, string, string, string];
  readonly oneLineResult: string;
  readonly threeReasons: readonly [string, string, string];
}

export interface ThreeKingdomsCharacterCandidate {
  readonly characterId: string;
  readonly displayName: string;
  readonly modelVersion: string;
  readonly globalVector: Readonly<Record<AnswerMysteryGlobalDimensionId, number>>;
  readonly localVector: Readonly<Record<ThreeKingdomsLocalDimensionId, number>>;
  readonly modelRationale: ThreeKingdomsCharacterRationale;
  readonly basicResult: ThreeKingdomsBasicResultContent;
}

export interface ThreeKingdomsPublishedTestCandidate {
  readonly status: 'CANDIDATE_FOR_HUMAN_CONTENT_MODEL_REVIEW';
  readonly versions: ThreeKingdomsVersionContract;
  readonly world: {
    readonly displayName: string;
    readonly description: string;
    readonly entertainmentDisclaimer: string;
  };
  readonly test: {
    readonly displayName: string;
    readonly introduction: string;
    readonly localDimensions: typeof THREE_KINGDOMS_LOCAL_DIMENSIONS;
    readonly dimensionWeights: Readonly<Record<ThreeKingdomsDimensionId, number>>;
    readonly questions: readonly ThreeKingdomsQuestion[];
  };
  readonly characters: readonly ThreeKingdomsCharacterCandidate[];
}
