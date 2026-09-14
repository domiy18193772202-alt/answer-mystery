import type {
  QuestionPresentationConfig,
  TypedResponse,
  WorldExperienceSpec,
} from '@answer-mystery/domain';
import type {
  AttemptAnswerDto,
  AttemptRecordDto,
  AttemptResultDto,
  ProfileTimelinePageResponse,
  ResultProfileEvolutionResponse,
  StageProfileResponse,
} from '@answer-mystery/schemas';
import type { UserDataExportDocument } from '@answer-mystery/domain/cloud-identity';
import type { ResultExperienceProjection } from '@answer-mystery/presentation';

export type MiniappEnvironment =
  'LOCAL_REVIEW' | 'WECHAT_DEV' | 'STAGING_FUTURE' | 'PRODUCTION_FUTURE';

export interface MiniappWorld {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly shortDescription: string;
  readonly longDescription: string;
  readonly themeKey: string;
  readonly accent: string;
  readonly symbol: string;
  readonly testSlug: string;
  readonly testName: string;
  readonly questionCount: number;
  readonly estimatedMinutes: number;
  readonly coverAsset: string | null;
}

export interface MiniappQuestionOption {
  readonly id: string;
  readonly label: string;
  readonly description: string;
  readonly asset: string | null;
}

export interface MiniappQuestion {
  readonly id: string;
  readonly type: 'single-choice' | 'binary' | 'image-choice' | 'slider' | 'ranking' | 'allocation';
  readonly prompt: string;
  readonly context: string;
  readonly helperText: string;
  readonly required: boolean;
  readonly presentation?: QuestionPresentationConfig | null;
  readonly options: readonly MiniappQuestionOption[];
}

export interface MiniappDefinition {
  readonly publicationId: string;
  readonly publicationVersion: number;
  readonly testVersionId: string;
  readonly modelVersionId: string;
  readonly resultTemplateVersionId: string;
  readonly world: MiniappWorld;
  readonly test: {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly subtitle: string;
    readonly description: string;
    readonly estimatedMinutes: number;
    readonly experience?: WorldExperienceSpec | null;
  };
  readonly questions: readonly MiniappQuestion[];
}

export interface MiniappCharacterProfileView {
  readonly biographySummary: string;
  readonly strengths: readonly string[];
  readonly blindSpots: readonly string[];
  readonly values: readonly string[];
  readonly representativeEvents: readonly {
    readonly title: string;
    readonly description: string;
  }[];
}

export interface MiniappLocalProjection {
  readonly why: readonly {
    readonly id: string;
    readonly title: string;
    readonly explanation: string;
  }[];
  readonly differences: readonly {
    readonly id: string;
    readonly title: string;
    readonly explanation: string;
  }[];
  readonly relatedCharacters: readonly {
    readonly id: string;
    readonly displayName: string;
    readonly identityLine: string;
    readonly keywords: readonly string[];
  }[];
}

export interface MiniappResultView {
  readonly attemptId: string;
  readonly completedAt: string;
  readonly world: MiniappWorld;
  readonly result: AttemptResultDto;
  readonly projection: ResultExperienceProjection | MiniappLocalProjection;
  readonly characterProfile: MiniappCharacterProfileView | null;
  readonly localReview: boolean;
  readonly saved: boolean;
}

export interface MiniappHistoryItem {
  readonly attemptId: string;
  readonly worldSlug: string;
  readonly worldName: string;
  readonly testSlug: string;
  readonly identityName: string;
  readonly oneLineResult: string;
  readonly completedAt: string;
  readonly retake: boolean;
}

export interface LocalReviewFixture {
  readonly definition: MiniappDefinition;
  readonly result: AttemptResultDto;
  readonly projection: MiniappLocalProjection;
  readonly characterProfile: MiniappCharacterProfileView;
}

export interface StartAttemptInput {
  readonly testSlug: string;
  readonly retake?: boolean;
}

export interface SaveAnswerInput {
  readonly attemptId: string;
  readonly questionId: string;
  readonly optionId: string;
  readonly response?: TypedResponse;
}

export interface MiniappShareReceipt {
  readonly available: boolean;
  readonly path: string | null;
}

export type WeChatExchangeResult =
  | {
      readonly state: 'AUTHENTICATED';
      readonly sessionToken: string;
      readonly claimOutcome: 'claimed' | 'already_claimed';
      readonly claimedAttemptCount: number;
    }
  | {
      readonly state: 'NOT_CONFIGURED';
      readonly claimedAttemptCount: 0;
    };

export interface MiniappAccountStatus {
  readonly kind: 'LOCAL_REVIEW' | 'GUEST' | 'WECHAT';
  readonly connected: boolean;
  readonly label: string;
}

export interface MiniappAccountDeletionReceipt {
  readonly state: 'ACCOUNT_DELETED';
  readonly outcome: 'deleted' | 'already_deleted';
  readonly completedAt: string;
}

export interface MiniappApiClient {
  readonly environment: MiniappEnvironment;
  getCatalog(): Promise<readonly MiniappWorld[]>;
  getDefinition(testSlug: string): Promise<MiniappDefinition>;
  startAttempt(input: StartAttemptInput): Promise<AttemptRecordDto>;
  getCurrentAttempt(testSlug: string): Promise<AttemptRecordDto | null>;
  saveAnswer(input: SaveAnswerInput): Promise<AttemptRecordDto>;
  completeAttempt(attemptId: string): Promise<AttemptRecordDto>;
  getResult(attemptId: string): Promise<MiniappResultView>;
  getHistory(): Promise<readonly MiniappHistoryItem[]>;
  getTimeline(): Promise<ProfileTimelinePageResponse>;
  getProfile(): Promise<StageProfileResponse>;
  getEvolution(attemptId: string): Promise<ResultProfileEvolutionResponse | null>;
  saveGuestHistory(): Promise<{ readonly saved: boolean; readonly claimedAttemptCount: number }>;
  exchangeWeChatCode(code: string): Promise<WeChatExchangeResult>;
  createShare(attemptId: string): Promise<MiniappShareReceipt>;
  getAccountStatus(): Promise<MiniappAccountStatus>;
  clearLocalReviewData(): Promise<void>;
  exportMyData(): Promise<UserDataExportDocument>;
  deleteAccount(): Promise<MiniappAccountDeletionReceipt>;
}

export interface LocalReviewAttempt extends AttemptRecordDto {
  readonly answers: readonly AttemptAnswerDto[];
  readonly localCompletedAt?: string;
  readonly localRetake?: boolean;
}

export interface KeyValueStorage {
  get<T>(key: string): T | undefined;
  set<T>(key: string, value: T): void;
  remove?(key: string): void;
}
