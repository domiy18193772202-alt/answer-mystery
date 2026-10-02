import Taro from '@tarojs/taro';
import {
  attemptRecordDtoSchema,
  historicalResultViewSchema,
  profileTimelinePageSchema,
  resultProfileEvolutionSchema,
  stageProfileResponseSchema,
} from '@answer-mystery/schemas';
import { buildResultExperienceProjection } from '@answer-mystery/presentation';
import type {
  KeyValueStorage,
  MiniappApiClient,
  MiniappAccountDeletionReceipt,
  MiniappEnvironment,
  MiniappHistoryItem,
  MiniappResultView,
  SaveAnswerInput,
  StartAttemptInput,
  WeChatExchangeResult,
} from '../../contracts';
import {
  USER_DATA_EXPORT_SCHEMA_VERSION,
  type UserDataExportDocument,
} from '@answer-mystery/domain/cloud-identity';
import { MiniappError } from '../../lib/errors';
import {
  MINIAPP_API_PATHS,
  normalizeApiBaseUrl,
  parseCatalogResponse,
  parseDefinitionResponse,
  resolveMiniappAssetUrl,
} from './http-contract';

const TOKEN_KEY = 'answer-mystery.miniapp.guest-session.v1';
const AUTH_TOKEN_KEY = 'answer-mystery.miniapp.auth-session.v1';
const CLAIM_IDEMPOTENCY_KEY = 'answer-mystery.miniapp.claim-idempotency.v1';
const SUBJECT_KEY = 'answer-mystery.miniapp.client-subject.v1';
const ACCOUNT_DELETION_IDEMPOTENCY_KEY = 'answer-mystery.miniapp.account-deletion.v1';

interface RequestOptions {
  readonly method?: 'GET' | 'POST' | 'PUT';
  readonly data?: unknown;
  readonly protected?: boolean;
}

function localIdentifier(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
}

function attemptEnvelope(value: unknown) {
  if (!value || typeof value !== 'object' || !('attempt' in value)) {
    throw new MiniappError('load', '测试记录暂时没有读出来。');
  }
  const attempt = (value as { readonly attempt: unknown }).attempt;
  return attempt === null ? null : attemptRecordDtoSchema.parse(attempt);
}

export class HttpMiniappApiClient implements MiniappApiClient {
  readonly environment: Exclude<MiniappEnvironment, 'LOCAL_REVIEW'>;
  private readonly baseUrl: string;
  private readonly clientSubject: string;

  constructor(
    environment: Exclude<MiniappEnvironment, 'LOCAL_REVIEW'>,
    baseUrl: string,
    private readonly storage: KeyValueStorage,
    private readonly assetBaseUrl: string = baseUrl,
  ) {
    this.environment = environment;
    this.baseUrl = normalizeApiBaseUrl(baseUrl, environment);
    this.clientSubject = storage.get<string>(SUBJECT_KEY) ?? localIdentifier('wechat-miniapp');
    storage.set(SUBJECT_KEY, this.clientSubject);
  }

  private async rawRequest(path: string, options: RequestOptions = {}): Promise<unknown> {
    const authToken = options.protected ? this.storage.get<string>(AUTH_TOKEN_KEY) : undefined;
    const guestToken = options.protected ? this.storage.get<string>(TOKEN_KEY) : undefined;
    try {
      const response = await Taro.request({
        url: `${this.baseUrl}${path}`,
        method: options.method ?? 'GET',
        data: options.data,
        timeout: 15000,
        header: {
          Accept: 'application/json',
          'Content-Type': 'application/json',
          'X-Answer-Mystery-Miniapp': 'wechat-miniapp-v1',
          'X-Answer-Mystery-Client-Subject': this.clientSubject,
          ...(authToken
            ? { Authorization: `WeChat ${authToken}` }
            : guestToken
              ? { Authorization: `Guest ${guestToken}` }
              : {}),
        },
      });
      if (response.statusCode < 200 || response.statusCode >= 300) {
        const body = response.data as { readonly error?: unknown; readonly retryable?: unknown };
        const errorCode = typeof body?.error === 'string' ? body.error : '';
        if (response.statusCode === 401 && options.protected) {
          if (authToken) this.storage.set(AUTH_TOKEN_KEY, '');
          else this.storage.set(TOKEN_KEY, '');
        }
        const message =
          response.statusCode === 401
            ? '访客记录需要重新连接，请再试一次。'
            : response.statusCode === 429
              ? '操作有些频繁，请稍后再试。'
              : errorCode === 'wechat_identity_not_configured'
                ? '真实微信登录尚未配置，本地审查仍可继续。'
                : '服务暂时没有回应，请稍后再试。';
        throw new MiniappError(
          errorCode.includes('identity') ? 'identity' : 'load',
          message,
          body?.retryable !== false,
        );
      }
      return response.data;
    } catch (error) {
      if (error instanceof MiniappError) throw error;
      throw new MiniappError('offline', '网络似乎没有连接。检查网络后再试一次。');
    }
  }

  private async ensureGuestSession(): Promise<void> {
    if (this.storage.get<string>(AUTH_TOKEN_KEY) || this.storage.get<string>(TOKEN_KEY)) return;
    const response = (await this.rawRequest(MINIAPP_API_PATHS.guestSession, {
      method: 'POST',
      data: {},
    })) as { readonly sessionToken?: unknown };
    if (typeof response.sessionToken !== 'string' || response.sessionToken.length < 32) {
      throw new MiniappError('identity', '访客记录暂时没有建立，请重试。');
    }
    this.storage.set(TOKEN_KEY, response.sessionToken);
  }

  private async protectedRequest(path: string, options: RequestOptions = {}): Promise<unknown> {
    await this.ensureGuestSession();
    try {
      return await this.rawRequest(path, { ...options, protected: true });
    } catch (error) {
      if (!(error instanceof MiniappError) || error.kind !== 'load') throw error;
      if (this.storage.get<string>(TOKEN_KEY)) throw error;
      await this.ensureGuestSession();
      return this.rawRequest(path, { ...options, protected: true });
    }
  }

  async getCatalog() {
    return parseCatalogResponse(await this.rawRequest(MINIAPP_API_PATHS.publicCatalog));
  }

  async getDefinition(testSlug: string) {
    return parseDefinitionResponse(
      await this.rawRequest(MINIAPP_API_PATHS.publicDefinition(testSlug)),
    );
  }

  async startAttempt(input: StartAttemptInput) {
    return attemptEnvelope(
      await this.protectedRequest(MINIAPP_API_PATHS.attemptStart, {
        method: 'POST',
        data: input,
      }),
    )!;
  }

  async getCurrentAttempt(testSlug: string) {
    return attemptEnvelope(
      await this.protectedRequest(
        `${MINIAPP_API_PATHS.attemptCurrent}?testSlug=${encodeURIComponent(testSlug)}`,
      ),
    );
  }

  async saveAnswer(input: SaveAnswerInput) {
    return attemptEnvelope(
      await this.protectedRequest(MINIAPP_API_PATHS.attemptAnswer, {
        method: 'PUT',
        data: input,
      }),
    )!;
  }

  async completeAttempt(attemptId: string) {
    return attemptEnvelope(
      await this.protectedRequest(MINIAPP_API_PATHS.attemptComplete, {
        method: 'POST',
        data: { attemptId },
      }),
    )!;
  }

  async getResult(attemptId: string): Promise<MiniappResultView> {
    const view = historicalResultViewSchema.parse(
      await this.protectedRequest(MINIAPP_API_PATHS.result(attemptId)),
    );
    const world = (await this.getCatalog()).find((candidate) => candidate.slug === view.worldSlug);
    if (!world) throw new MiniappError('load', '这份结果所属的秘境暂时不可用。', false);
    const experience = view.result.experience;
    if (!experience) {
      throw new MiniappError('load', '这份结果内容暂时没有准备完整，请稍后再试。', false);
    }
    const projection = buildResultExperienceProjection(experience);
    return {
      attemptId: view.attemptId,
      completedAt: view.completedAt,
      world,
      result: {
        ...view.result,
        portraitAsset: resolveMiniappAssetUrl(
          view.result.portraitAsset,
          this.assetBaseUrl,
          this.environment,
        ),
      },
      projection: {
        ...projection,
        relatedCharacters: projection.relatedCharacters.map((character) => ({
          ...character,
          portraitAsset: resolveMiniappAssetUrl(
            character.portraitAsset,
            this.assetBaseUrl,
            this.environment,
          ),
        })),
      },
      characterProfile: {
        biographySummary: experience.characterProfile.biographySummary,
        strengths: experience.characterProfile.strengths,
        blindSpots: experience.characterProfile.blindSpots,
        values: experience.characterProfile.values,
        representativeEvents: experience.characterProfile.representativeEvents.map(
          ({ title, description }) => ({ title, description }),
        ),
      },
      localReview: false,
      saved: view.saved,
    };
  }

  async getTimeline() {
    return profileTimelinePageSchema.parse(
      await this.protectedRequest(`${MINIAPP_API_PATHS.timeline}?limit=50`),
    );
  }

  async getHistory(): Promise<readonly MiniappHistoryItem[]> {
    const timeline = await this.getTimeline();
    return timeline.events
      .filter(
        (
          event,
        ): event is Extract<
          (typeof timeline.events)[number],
          { readonly type: 'TEST_COMPLETED' | 'RETAKE' }
        > => event.type === 'TEST_COMPLETED' || event.type === 'RETAKE',
      )
      .map((event) => ({
        attemptId: event.attemptId,
        worldSlug: event.worldSlug ?? event.worldId,
        worldName: event.worldName,
        testSlug: event.testSlug ?? event.testFamilyId,
        identityName: event.identityName,
        oneLineResult: '',
        completedAt: event.occurredAt,
        retake: event.type === 'RETAKE',
      }));
  }

  async getProfile() {
    return stageProfileResponseSchema.parse(await this.protectedRequest(MINIAPP_API_PATHS.profile));
  }

  async getEvolution(attemptId: string) {
    return resultProfileEvolutionSchema.parse(
      await this.protectedRequest(MINIAPP_API_PATHS.evolution(attemptId)),
    );
  }

  async saveGuestHistory() {
    return { saved: false, claimedAttemptCount: 0 };
  }

  async exchangeWeChatCode(code: string): Promise<WeChatExchangeResult> {
    const existingSession = this.storage.get<string>(AUTH_TOKEN_KEY);
    if (existingSession) {
      return {
        state: 'AUTHENTICATED' as const,
        sessionToken: existingSession,
        claimOutcome: 'already_claimed' as const,
        claimedAttemptCount: 0,
      };
    }
    const idempotencyKey =
      this.storage.get<string>(CLAIM_IDEMPOTENCY_KEY) ?? localIdentifier('wechat-claim');
    this.storage.set(CLAIM_IDEMPOTENCY_KEY, idempotencyKey);
    const response = (await this.protectedRequest(MINIAPP_API_PATHS.wechatExchange, {
      method: 'POST',
      data: { code, idempotencyKey },
    })) as Record<string, unknown>;
    if (response.state === 'NOT_CONFIGURED' && response.claimedAttemptCount === 0) {
      return { state: 'NOT_CONFIGURED' as const, claimedAttemptCount: 0 as const };
    }
    const claimOutcome = response.claimOutcome;
    if (
      response.state !== 'AUTHENTICATED' ||
      typeof response.sessionToken !== 'string' ||
      !/^[A-Za-z0-9_-]{43,128}$/.test(response.sessionToken) ||
      (claimOutcome !== 'claimed' && claimOutcome !== 'already_claimed') ||
      typeof response.claimedAttemptCount !== 'number' ||
      !Number.isSafeInteger(response.claimedAttemptCount) ||
      response.claimedAttemptCount < 0
    ) {
      throw new MiniappError('identity', '微信身份返回的保存凭据无效，本次访客记录仍保留。');
    }
    this.storage.set(AUTH_TOKEN_KEY, response.sessionToken);
    this.storage.set(TOKEN_KEY, '');
    this.storage.set(CLAIM_IDEMPOTENCY_KEY, '');
    return {
      state: 'AUTHENTICATED' as const,
      sessionToken: response.sessionToken,
      claimOutcome,
      claimedAttemptCount: response.claimedAttemptCount,
    };
  }

  async createShare(attemptId: string) {
    const response = (await this.protectedRequest(MINIAPP_API_PATHS.share, {
      method: 'POST',
      data: { kind: 'RESULT', attemptId, requestId: localIdentifier('miniapp-share') },
    })) as { readonly path?: unknown };
    return {
      available: typeof response.path === 'string',
      path: typeof response.path === 'string' ? response.path : null,
    };
  }

  async getAccountStatus() {
    const connected = Boolean(this.storage.get<string>(AUTH_TOKEN_KEY));
    return {
      kind: connected ? ('WECHAT' as const) : ('GUEST' as const),
      connected,
      label: connected ? '已连接微信' : '当前为访客',
    };
  }

  async clearLocalReviewData(): Promise<void> {
    throw new MiniappError(
      'identity',
      '当前不是本地审查模式；清除本机记录不会替代正式账号注销。',
      false,
    );
  }

  async exportMyData(): Promise<UserDataExportDocument> {
    if (!this.storage.get<string>(AUTH_TOKEN_KEY)) {
      throw new MiniappError('identity', '请先连接微信，再导出正式账号数据。', false);
    }
    const response = (await this.rawRequest(MINIAPP_API_PATHS.dataExport, {
      method: 'POST',
      protected: true,
      data: {},
    })) as Partial<UserDataExportDocument>;
    if (
      response.schemaVersion !== USER_DATA_EXPORT_SCHEMA_VERSION ||
      response.kind !== 'ANSWER_MYSTERY_USER_DATA' ||
      typeof response.generatedAt !== 'string' ||
      Number.isNaN(Date.parse(response.generatedAt)) ||
      !response.data ||
      typeof response.data !== 'object'
    ) {
      throw new MiniappError('identity', '导出的数据格式无法确认，请稍后再试。');
    }
    return response as UserDataExportDocument;
  }

  async deleteAccount(): Promise<MiniappAccountDeletionReceipt> {
    if (!this.storage.get<string>(AUTH_TOKEN_KEY)) {
      throw new MiniappError('identity', '请先连接微信，再管理正式账号。', false);
    }
    const idempotencyKey =
      this.storage.get<string>(ACCOUNT_DELETION_IDEMPOTENCY_KEY) ??
      localIdentifier('account-delete');
    this.storage.set(ACCOUNT_DELETION_IDEMPOTENCY_KEY, idempotencyKey);
    const response = (await this.rawRequest(MINIAPP_API_PATHS.accountDelete, {
      method: 'POST',
      protected: true,
      data: { idempotencyKey },
    })) as Record<string, unknown>;
    if (
      response.state !== 'ACCOUNT_DELETED' ||
      (response.outcome !== 'deleted' && response.outcome !== 'already_deleted') ||
      typeof response.completedAt !== 'string' ||
      Number.isNaN(Date.parse(response.completedAt))
    ) {
      throw new MiniappError('identity', '账号注销回执无法确认，请使用原操作重试。');
    }
    for (const key of [
      AUTH_TOKEN_KEY,
      TOKEN_KEY,
      CLAIM_IDEMPOTENCY_KEY,
      ACCOUNT_DELETION_IDEMPOTENCY_KEY,
    ]) {
      if (this.storage.remove) this.storage.remove(key);
      else this.storage.set(key, '');
    }
    return {
      state: response.state,
      outcome: response.outcome,
      completedAt: response.completedAt,
    };
  }
}
