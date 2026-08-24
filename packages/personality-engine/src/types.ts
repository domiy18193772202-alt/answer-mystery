export const GLOBAL_DIMENSION_IDS = [
  'socialEnergy',
  'exploration',
  'decisionWarmth',
  'structure',
  'risk',
  'dominance',
  'principle',
  'stress',
] as const;

export type GlobalDimensionId = (typeof GLOBAL_DIMENSION_IDS)[number];
export type LocalDimensionId = string;
export type DimensionId = GlobalDimensionId | LocalDimensionId;
export type DimensionScope = 'global' | 'local';
export type ModelVersion = string;
export type TestVersion = string;

export interface LocalDimensionDefinition {
  readonly id: LocalDimensionId;
  readonly label?: string;
}

export interface OptionWeight {
  readonly dimensionId: DimensionId;
  readonly effect: number;
}

export interface OptionDefinition {
  readonly optionId: string;
  readonly weights: readonly OptionWeight[];
}

export interface QuestionDefinition {
  readonly questionId: string;
  readonly required?: boolean;
  readonly questionWeight?: number;
  readonly options: readonly OptionDefinition[];
}

export interface TestDefinition {
  readonly testId: string;
  readonly testVersion: TestVersion;
  readonly localDimensions?: readonly LocalDimensionDefinition[];
  readonly questions: readonly QuestionDefinition[];
  readonly dimensionWeights?: Readonly<Record<string, number>>;
}

export interface CharacterVector {
  readonly characterId: string;
  readonly modelVersion: ModelVersion;
  readonly globalVector: Readonly<Record<GlobalDimensionId, number>>;
  readonly localVector?: Readonly<Record<string, number>>;
}

export interface EngineModel {
  readonly modelVersion: ModelVersion;
  readonly test: TestDefinition;
  readonly characters: readonly CharacterVector[];
}

export interface AnswerInput {
  readonly questionId: string;
  readonly optionId: string;
}

export interface ScoreInput {
  readonly model: EngineModel;
  readonly answers: readonly AnswerInput[];
  readonly testVersion: TestVersion;
  readonly modelVersion: ModelVersion;
  readonly topN?: number;
}

export interface DimensionScore {
  readonly dimensionId: DimensionId;
  readonly scope: DimensionScope;
  readonly raw: number;
  readonly possibleMin: number;
  readonly possibleMax: number;
  readonly normalized: number;
  readonly coverage: number;
  readonly measured: boolean;
}

export type GlobalScoreVector = Record<GlobalDimensionId, DimensionScore>;
export type LocalScoreVector = Record<string, DimensionScore>;

export interface NormalizedDimensionValue {
  readonly normalized: number;
  readonly measured: boolean;
}

export interface NormalizedVector {
  readonly globalVector: Readonly<Record<GlobalDimensionId, NormalizedDimensionValue>>;
  readonly localVector?: Readonly<Record<string, NormalizedDimensionValue>>;
}

export interface RankCharactersInput {
  readonly model: EngineModel;
  readonly vector: NormalizedVector;
  readonly topN?: number;
}

export interface MatchVectorEntry {
  readonly dimensionId: DimensionId;
  readonly scope: DimensionScope;
  readonly value: number;
  readonly weight: number;
}

export interface DimensionContribution {
  readonly dimensionId: DimensionId;
  readonly scope: DimensionScope;
  readonly userValue: number;
  readonly characterValue: number;
  readonly absoluteDifference: number;
  readonly weight: number;
  readonly weightedContribution: number;
}

export interface CharacterMatch {
  readonly characterId: string;
  readonly distance: number;
  readonly similarity: number;
  readonly participatingDimensions: readonly DimensionId[];
  readonly closestDimensions: readonly DimensionId[];
  readonly largestGaps: readonly DimensionId[];
  readonly dimensionContributions: readonly DimensionContribution[];
}

export interface ScoreResult {
  readonly testVersion: TestVersion;
  readonly modelVersion: ModelVersion;
  readonly globalVector: GlobalScoreVector;
  readonly localVector: LocalScoreVector;
  readonly matchVector: readonly MatchVectorEntry[];
  readonly finalCharacterId: string;
  readonly matchScore: number;
  readonly topMatches: readonly CharacterMatch[];
}

export interface ValidationIssue {
  readonly code: string;
  readonly path: string;
  readonly message: string;
}

export interface ValidationResult {
  readonly valid: boolean;
  readonly issues: readonly ValidationIssue[];
}

export type SimulationStrategy = 'random_uniform' | 'structured_profiles' | 'balanced-random';

export interface SimulationThresholds {
  readonly lowHitRate: number;
  readonly highHitRate: number;
  readonly characterOverlapDistance: number;
}

export interface SimulationInput {
  readonly model: EngineModel;
  readonly sampleCount: number;
  readonly seed: number;
  readonly strategy: SimulationStrategy;
  readonly thresholds?: Partial<SimulationThresholds>;
}

export interface CharacterHitDistribution {
  readonly characterId: string;
  readonly count: number;
  readonly rate: number;
}

export interface CharacterPairDistance {
  readonly characterA: string;
  readonly characterB: string;
  readonly distance: number;
  readonly similarity: number;
}

export type SimulatorDiagnosticCode =
  'UNREACHABLE_CHARACTER' | 'LOW_HIT_RATE' | 'HIGH_HIT_RATE' | 'CHARACTER_OVERLAP';

export interface SimulatorDiagnostic {
  readonly code: SimulatorDiagnosticCode;
  readonly characterIds: readonly string[];
  readonly value: number;
  readonly threshold: number;
}

export interface DeferredSimulatorDiagnostic {
  readonly code: 'LOW_QUESTION_CONTRIBUTION';
  readonly status: 'NOT_IMPLEMENTED_UNTIL_REAL_ATTEMPT_DATA';
}

export interface SimulationDimensionCoverage {
  readonly dimensionId: DimensionId;
  readonly questionCount: number;
  readonly optionCount: number;
  readonly absoluteSignal: number;
}

export type QuestionContributionCode =
  'QUESTION_NO_CONTRIBUTION' | 'OPTION_NO_CONTRIBUTION' | 'QUESTION_SINGLE_LOW_WEIGHT_DIMENSION';

export interface SimulationQuestionContribution {
  readonly code: QuestionContributionCode;
  readonly questionId: string;
  readonly optionId?: string;
  readonly dimensionIds: readonly DimensionId[];
  readonly message: string;
}

export interface SimulationResult {
  readonly testVersion: TestVersion;
  readonly modelVersion: ModelVersion;
  readonly sampleCount: number;
  readonly seed: number;
  readonly strategy: SimulationStrategy;
  readonly characterHitCounts: Readonly<Record<string, number>>;
  readonly characterHitRates: Readonly<Record<string, number>>;
  readonly distribution: readonly CharacterHitDistribution[];
  readonly optionSelectionCounts: Readonly<Record<string, Readonly<Record<string, number>>>>;
  readonly unreachableCharacters: readonly string[];
  readonly characterPairDistances: readonly CharacterPairDistance[];
  readonly dimensionCoverage: readonly SimulationDimensionCoverage[];
  readonly questionContribution: readonly SimulationQuestionContribution[];
  readonly diagnostics: readonly SimulatorDiagnostic[];
  readonly deferredDiagnostics: readonly DeferredSimulatorDiagnostic[];
}
