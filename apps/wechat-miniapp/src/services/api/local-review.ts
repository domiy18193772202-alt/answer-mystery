import type {
  AttemptAnswerDto,
  AttemptRecordDto,
  ProfileTimelinePageResponse,
  StageProfileResponse,
} from '@answer-mystery/schemas';
import { LOCAL_REVIEW_FIXTURES } from '../../generated/local-review-fixtures.generated';
import type {
  KeyValueStorage,
  LocalReviewAttempt,
  LocalReviewFixture,
  MiniappApiClient,
  MiniappAccountDeletionReceipt,
  MiniappHistoryItem,
  MiniappResultView,
  MiniappShareReceipt,
  SaveAnswerInput,
  StartAttemptInput,
  WeChatExchangeResult,
} from '../../contracts';
import { MiniappError } from '../../lib/errors';

const STATE_KEY = 'answer-mystery.gate9.local-review.v1';

interface LocalReviewState {
  readonly nextSequence: number;
  readonly attempts: readonly LocalReviewAttempt[];
}

function emptyState(): LocalReviewState {
  return { nextSequence: 1, attempts: [] };
}

function fixtureForTest(testSlug: string): LocalReviewFixture {
  const fixture = LOCAL_REVIEW_FIXTURES.find(
    (candidate) => candidate.definition.test.slug === testSlug,
  );
  if (!fixture) throw new MiniappError('load', '这个秘境暂时没有找到，请返回首页重新选择。', false);
  return fixture;
}

function replaceAttempt(state: LocalReviewState, attempt: LocalReviewAttempt): LocalReviewState {
  return {
    ...state,
    attempts: [
      ...state.attempts.filter((candidate) => candidate.attemptId !== attempt.attemptId),
      attempt,
    ],
  };
}

function asRecord(attempt: LocalReviewAttempt): AttemptRecordDto {
  return {
    attemptId: attempt.attemptId,
    testId: attempt.testId,
    testVersion: attempt.testVersion,
    worldId: attempt.worldId,
    worldSlug: attempt.worldSlug,
    worldName: attempt.worldName,
    testSlug: attempt.testSlug,
    testName: attempt.testName,
    publicationVersion: attempt.publicationVersion,
    questionCount: attempt.questionCount,
    status: attempt.status,
    currentQuestionIndex: attempt.currentQuestionIndex,
    answers: attempt.answers,
    result: attempt.result,
    saved: attempt.saved,
    claimedFromGuest: attempt.claimedFromGuest,
  };
}

function answerMatchesQuestion(
  fixture: LocalReviewFixture,
  input: SaveAnswerInput,
): AttemptAnswerDto {
  const question = fixture.definition.questions.find(
    (candidate) => candidate.id === input.questionId,
  );
  if (!question) throw new MiniappError('save', '这道题已经更新，请返回后重新进入测试。', false);
  if (input.response && input.response.type !== question.type) {
    throw new MiniappError('save', '这道选择的格式不完整，请重新选择。', false);
  }
  if (
    ['single-choice', 'binary', 'image-choice'].includes(question.type) &&
    !question.options.some((option) => option.id === input.optionId)
  ) {
    throw new MiniappError('save', '没有找到这项选择，请重新选择。', false);
  }
  return {
    questionId: input.questionId,
    optionId: input.optionId,
    ...(input.response ? { response: input.response } : {}),
  };
}

export class LocalReviewApiClient implements MiniappApiClient {
  readonly environment = 'LOCAL_REVIEW' as const;

  constructor(private readonly storage: KeyValueStorage) {}

  private read(): LocalReviewState {
    const stored = this.storage.get<LocalReviewState>(STATE_KEY);
    return stored && Number.isInteger(stored.nextSequence) && Array.isArray(stored.attempts)
      ? stored
      : emptyState();
  }

  private write(state: LocalReviewState): void {
    this.storage.set(STATE_KEY, state);
  }

  async getCatalog() {
    return LOCAL_REVIEW_FIXTURES.map((fixture) => fixture.definition.world);
  }

  async getDefinition(testSlug: string) {
    return fixtureForTest(testSlug).definition;
  }

  async startAttempt(input: StartAttemptInput): Promise<AttemptRecordDto> {
    const fixture = fixtureForTest(input.testSlug);
    const state = this.read();
    const resumable = input.retake
      ? undefined
      : [...state.attempts]
          .reverse()
          .find(
            (attempt) => attempt.testSlug === input.testSlug && attempt.status === 'in_progress',
          );
    if (resumable) return asRecord(resumable);
    const sequence = state.nextSequence;
    const hasEarlierResult = state.attempts.some(
      (attempt) => attempt.testSlug === input.testSlug && attempt.status === 'completed',
    );
    const attempt: LocalReviewAttempt = {
      attemptId: `local-review-${sequence}`,
      testId: fixture.definition.test.id,
      testVersion: fixture.definition.testVersionId,
      worldId: fixture.definition.world.id,
      worldSlug: fixture.definition.world.slug,
      worldName: fixture.definition.world.name,
      testSlug: fixture.definition.test.slug,
      testName: fixture.definition.test.name,
      publicationVersion: fixture.definition.publicationVersion,
      questionCount: fixture.definition.questions.length,
      status: 'in_progress',
      currentQuestionIndex: 0,
      answers: [],
      result: null,
      saved: false,
      claimedFromGuest: false,
      localRetake: Boolean(input.retake || hasEarlierResult),
    };
    this.write({ nextSequence: sequence + 1, attempts: [...state.attempts, attempt] });
    return asRecord(attempt);
  }

  async getCurrentAttempt(testSlug: string): Promise<AttemptRecordDto | null> {
    const attempt = [...this.read().attempts]
      .reverse()
      .find((candidate) => candidate.testSlug === testSlug && candidate.status === 'in_progress');
    return attempt ? asRecord(attempt) : null;
  }

  async saveAnswer(input: SaveAnswerInput): Promise<AttemptRecordDto> {
    const state = this.read();
    const attempt = state.attempts.find((candidate) => candidate.attemptId === input.attemptId);
    if (!attempt || attempt.status !== 'in_progress' || !attempt.testSlug) {
      throw new MiniappError('save', '这次测试已经结束或没有找到，请重新开始。', false);
    }
    const answer = answerMatchesQuestion(fixtureForTest(attempt.testSlug), input);
    const answers = [
      ...attempt.answers.filter((candidate) => candidate.questionId !== answer.questionId),
      answer,
    ];
    const next = { ...attempt, answers };
    this.write(replaceAttempt(state, next));
    return asRecord(next);
  }

  async completeAttempt(attemptId: string): Promise<AttemptRecordDto> {
    const state = this.read();
    const attempt = state.attempts.find((candidate) => candidate.attemptId === attemptId);
    if (!attempt?.testSlug || attempt.status !== 'in_progress') {
      throw new MiniappError('complete', '这次测试已经结束或没有找到，请返回“我的”查看。', false);
    }
    const fixture = fixtureForTest(attempt.testSlug);
    const answered = new Set(attempt.answers.map((answer) => answer.questionId));
    if (fixture.definition.questions.some((question) => !answered.has(question.id))) {
      throw new MiniappError('complete', '还有题目没有完成，请检查后再揭晓结果。', false);
    }
    const next: LocalReviewAttempt = {
      ...attempt,
      status: 'completed',
      result: fixture.result,
      currentQuestionIndex: Math.max(0, fixture.definition.questions.length - 1),
      localCompletedAt: new Date().toISOString(),
    };
    this.write(replaceAttempt(state, next));
    return asRecord(next);
  }

  async getResult(attemptId: string): Promise<MiniappResultView> {
    const attempt = this.read().attempts.find((candidate) => candidate.attemptId === attemptId);
    if (!attempt?.testSlug || attempt.status !== 'completed' || !attempt.result) {
      throw new MiniappError('load', '没有找到这份结果，请从“我的”重新进入。', false);
    }
    const fixture = fixtureForTest(attempt.testSlug);
    return {
      attemptId,
      completedAt: attempt.localCompletedAt ?? new Date(0).toISOString(),
      world: fixture.definition.world,
      result: attempt.result,
      projection: fixture.projection,
      characterProfile: fixture.characterProfile,
      localReview: true,
      saved: attempt.saved,
    };
  }

  async getHistory(): Promise<readonly MiniappHistoryItem[]> {
    return this.read()
      .attempts.filter(
        (
          attempt,
        ): attempt is LocalReviewAttempt & {
          readonly result: NonNullable<LocalReviewAttempt['result']>;
          readonly testSlug: string;
          readonly worldSlug: string;
          readonly worldName: string;
          readonly localCompletedAt: string;
        } =>
          attempt.status === 'completed' &&
          Boolean(
            attempt.result &&
            attempt.testSlug &&
            attempt.worldSlug &&
            attempt.worldName &&
            attempt.localCompletedAt,
          ),
      )
      .map((attempt) => ({
        attemptId: attempt.attemptId,
        worldSlug: attempt.worldSlug,
        worldName: attempt.worldName,
        testSlug: attempt.testSlug,
        identityName: attempt.result.displayName,
        oneLineResult: attempt.result.oneLineResult,
        completedAt: attempt.localCompletedAt,
        retake: Boolean(attempt.localRetake),
      }))
      .sort((left, right) => right.completedAt.localeCompare(left.completedAt));
  }

  async getTimeline(): Promise<ProfileTimelinePageResponse> {
    const history = await this.getHistory();
    return {
      events: history.map((item) => ({
        type: item.retake ? 'RETAKE' : 'TEST_COMPLETED',
        id: `timeline-${item.attemptId}`,
        occurredAt: item.completedAt,
        attemptId: item.attemptId,
        testFamilyId: item.testSlug,
        testVersion: 'local-review-display-only',
        worldId: item.worldSlug,
        worldName: item.worldName,
        worldSlug: item.worldSlug,
        testSlug: item.testSlug,
        identityName: item.identityName,
        resultPath: `/my-mystery/results/${item.attemptId}`,
        profileChange: null,
      })),
      nextCursor: null,
    };
  }

  async getProfile(): Promise<StageProfileResponse> {
    return { profile: null, authenticated: false };
  }

  async getEvolution(): Promise<null> {
    return null;
  }

  async saveGuestHistory() {
    const state = this.read();
    const completed = state.attempts.filter((attempt) => attempt.status === 'completed');
    this.write({
      ...state,
      attempts: state.attempts.map((attempt) =>
        attempt.status === 'completed' ? { ...attempt, saved: true } : attempt,
      ),
    });
    return { saved: true, claimedAttemptCount: completed.length };
  }

  async exchangeWeChatCode(): Promise<WeChatExchangeResult> {
    return { state: 'NOT_CONFIGURED', claimedAttemptCount: 0 };
  }

  async createShare(): Promise<MiniappShareReceipt> {
    return { available: false, path: null };
  }

  async getAccountStatus() {
    return {
      kind: 'LOCAL_REVIEW' as const,
      connected: false,
      label: '本机审查记录',
    };
  }

  async clearLocalReviewData(): Promise<void> {
    if (this.storage.remove) this.storage.remove(STATE_KEY);
    else this.storage.set(STATE_KEY, '');
  }

  async exportMyData(): Promise<never> {
    throw new MiniappError(
      'identity',
      '本地审查模式没有正式账号数据；连接正式账号后才可导出。',
      false,
    );
  }

  async deleteAccount(): Promise<MiniappAccountDeletionReceipt> {
    throw new MiniappError(
      'identity',
      '本地审查模式没有正式账号；这里只能清除当前设备的本机记录。',
      false,
    );
  }
}
