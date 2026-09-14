import type { MiniappDefinition, MiniappEnvironment, MiniappWorld } from '../../contracts';
import { MiniappError } from '../../lib/errors';
import { presentationForTheme } from '../../lib/world-presentation';
import productionAssets from '../../../config/production-assets.json';

interface ProductionAssetEntry {
  readonly approvalId: string;
  readonly sourceReference: string;
  readonly remoteUrl: string;
  readonly reviewStatus: 'approved';
  readonly commercialUseApproved: true;
  readonly approvedAt: string;
  readonly approvedByReference: string;
  readonly owner: string;
  readonly licenseProofReference: string;
  readonly contentHash: `sha256:${string}`;
}

const APPROVED_PRODUCTION_ASSETS = productionAssets as readonly ProductionAssetEntry[];

export const MINIAPP_API_PATHS = {
  guestSession: '/api/miniapp/guest/session',
  attemptStart: '/api/miniapp/attempt/start',
  attemptCurrent: '/api/miniapp/attempt/current',
  attemptAnswer: '/api/miniapp/attempt/answer',
  attemptComplete: '/api/miniapp/attempt/complete',
  profile: '/api/miniapp/me/profile',
  timeline: '/api/miniapp/me/timeline',
  result: (attemptId: string) => `/api/miniapp/me/results/${encodeURIComponent(attemptId)}`,
  evolution: (attemptId: string) =>
    `/api/miniapp/me/results/${encodeURIComponent(attemptId)}/evolution`,
  share: '/api/miniapp/share',
  wechatExchange: '/api/miniapp/identity/wechat/exchange',
  accountDelete: '/api/miniapp/account/delete',
  dataExport: '/api/miniapp/account/data-export',
  wechatUnlink: '/api/miniapp/account/wechat-unlink',
  publicCatalog: '/api/public/catalog',
  publicDefinition: (testSlug: string, version?: number) =>
    `/api/public/tests/${encodeURIComponent(testSlug)}${version ? `?version=${version}` : ''}`,
} as const;

export function normalizeApiBaseUrl(
  input: string,
  environment: Exclude<MiniappEnvironment, 'LOCAL_REVIEW'>,
): string {
  let url: URL;
  try {
    url = new URL(input);
  } catch {
    throw new MiniappError('load', '开发服务地址尚未配置。', false);
  }
  if (url.username || url.password || url.search || url.hash || url.pathname !== '/') {
    throw new MiniappError('load', '开发服务地址格式不正确。', false);
  }
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  if (
    (environment === 'STAGING_FUTURE' || environment === 'PRODUCTION_FUTURE') &&
    (url.protocol !== 'https:' || loopback)
  ) {
    throw new MiniappError('load', '未来生产环境只接受正式 HTTPS 服务地址。', false);
  }
  if (
    environment === 'WECHAT_DEV' &&
    url.protocol !== 'https:' &&
    !(loopback && url.protocol === 'http:')
  ) {
    throw new MiniappError('load', '开发环境只接受 HTTPS，或开发者工具中的本机地址。', false);
  }
  return url.origin;
}

export function resolveMiniappAssetUrl(
  input: string | null | undefined,
  baseUrl: string,
  environment: Exclude<MiniappEnvironment, 'LOCAL_REVIEW'>,
): string | null {
  if (!input) return null;
  const productionEntry =
    environment === 'PRODUCTION_FUTURE'
      ? APPROVED_PRODUCTION_ASSETS.find(
          (entry) =>
            entry.sourceReference === input &&
            entry.reviewStatus === 'approved' &&
            entry.commercialUseApproved === true,
        )
      : undefined;
  if (environment === 'PRODUCTION_FUTURE' && !productionEntry) return null;
  let url: URL;
  try {
    url = new URL(productionEntry?.remoteUrl ?? input, `${baseUrl}/`);
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(url.hostname);
  if (environment === 'PRODUCTION_FUTURE') {
    let configuredOrigin: string;
    try {
      configuredOrigin = new URL(baseUrl).origin;
    } catch {
      return null;
    }
    return url.protocol === 'https:' && !loopback && url.origin === configuredOrigin
      ? url.toString()
      : null;
  }
  if (environment === 'STAGING_FUTURE') {
    return url.protocol === 'https:' && !loopback ? url.toString() : null;
  }
  if (url.protocol === 'https:' || (url.protocol === 'http:' && loopback)) {
    return url.toString();
  }
  return null;
}

function record(value: unknown, path: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new MiniappError('load', `${path} 的内容无法读取。`, false);
  }
  return value as Record<string, unknown>;
}

function text(value: unknown, path: string, maximum = 4096): string {
  if (typeof value !== 'string' || !value || value.length > maximum) {
    throw new MiniappError('load', `${path} 的内容不完整。`, false);
  }
  return value;
}

function positiveInteger(value: unknown, path: string): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value <= 0 || value > 1_000_000) {
    throw new MiniappError('load', `${path} 的数量不正确。`, false);
  }
  return value;
}

function nullableAsset(value: unknown): string | null {
  return typeof value === 'string' && value.length <= 2048 ? value : null;
}

function worldFromEntry(entry: Record<string, unknown>): MiniappWorld {
  const world = record(entry.world, '秘境');
  const test = record(entry.test, '测试');
  const themeKey = text(world.themeKey, '秘境主题', 128);
  const presentation = presentationForTheme(themeKey);
  return {
    id: text(world.id, '秘境编号', 256),
    slug: text(world.slug, '秘境路径', 128),
    name: text(world.name, '秘境名称', 256),
    shortDescription: text(world.shortDescription, '秘境简介'),
    longDescription: text(world.longDescription, '秘境介绍'),
    themeKey,
    accent: presentation.accent,
    symbol: presentation.symbol,
    testSlug: text(test.slug, '测试路径', 128),
    testName: text(test.name, '测试名称', 256),
    questionCount: positiveInteger(entry.questionCount, '题目'),
    estimatedMinutes: positiveInteger(test.estimatedMinutes, '预计时间'),
    coverAsset:
      nullableAsset(test.heroAsset) ??
      nullableAsset(world.heroAsset) ??
      nullableAsset(test.coverAsset) ??
      nullableAsset(world.coverAsset),
  };
}

export function parseCatalogResponse(value: unknown): readonly MiniappWorld[] {
  const response = record(value, '秘境列表');
  if (response.ok !== true || !Array.isArray(response.catalog) || response.catalog.length > 100) {
    throw new MiniappError('catalog', '秘境列表暂时没有准备好。');
  }
  const worlds = response.catalog.map((candidate) => {
    const entry = record(candidate, '秘境条目');
    if (entry.availability !== 'available') {
      throw new MiniappError('catalog', '秘境开放状态无法确认。', false);
    }
    return worldFromEntry(entry);
  });
  if (
    new Set(worlds.map((world) => world.slug)).size !== worlds.length ||
    new Set(worlds.map((world) => world.testSlug)).size !== worlds.length
  ) {
    throw new MiniappError('catalog', '秘境列表出现重复内容。', false);
  }
  return worlds;
}

export function parseDefinitionResponse(value: unknown): MiniappDefinition {
  const response = record(value, '测试内容');
  const definition = record(response.definition, '测试定义');
  if (response.ok !== true) throw new MiniappError('load', '测试内容暂时没有准备好。');
  const publication = record(definition.publication, '发布信息');
  const testVersion = record(definition.testVersion, '测试版本');
  const modelVersion = record(definition.modelVersion, '匹配版本');
  const resultTemplateVersion = record(definition.resultTemplateVersion, '结果版本');
  const snapshot = record(testVersion.snapshot, '测试内容');
  const world = record(snapshot.world, '秘境');
  const test = record(snapshot.test, '测试');
  const questions = snapshot.questions;
  if (!Array.isArray(questions) || questions.length === 0 || questions.length > 128) {
    throw new MiniappError('load', '题目数量不正确。', false);
  }
  const catalogWorld = worldFromEntry({ world, test, questionCount: questions.length });
  return {
    publicationId: text(publication.id, '发布编号', 256),
    publicationVersion: positiveInteger(publication.versionNumber, '发布版本'),
    testVersionId: text(testVersion.id, '测试版本编号', 256),
    modelVersionId: text(modelVersion.id, '匹配版本编号', 256),
    resultTemplateVersionId: text(resultTemplateVersion.id, '结果版本编号', 256),
    world: catalogWorld,
    test: {
      id: text(test.id, '测试编号', 256),
      slug: text(test.slug, '测试路径', 128),
      name: text(test.name, '测试名称', 256),
      subtitle: text(test.subtitle, '测试副标题'),
      description: text(test.description, '测试介绍'),
      estimatedMinutes: positiveInteger(test.estimatedMinutes, '预计时间'),
      ...(test.experience && typeof test.experience === 'object'
        ? { experience: test.experience as MiniappDefinition['test']['experience'] }
        : {}),
    },
    questions: questions.map((candidate) => {
      const question = record(candidate, '题目');
      const type = text(question.type, '题型', 32);
      if (
        !['single-choice', 'binary', 'image-choice', 'slider', 'ranking', 'allocation'].includes(
          type,
        )
      ) {
        throw new MiniappError('load', '遇到了暂不支持的题型。', false);
      }
      if (
        !Array.isArray(question.options) ||
        question.options.length < 2 ||
        question.options.length > 12
      ) {
        throw new MiniappError('load', '题目选项不完整。', false);
      }
      return {
        id: text(question.id, '题目编号', 256),
        type: type as MiniappDefinition['questions'][number]['type'],
        prompt: text(question.prompt, '题干'),
        context: typeof question.context === 'string' ? question.context : '',
        helperText: typeof question.helperText === 'string' ? question.helperText : '',
        required: question.required !== false,
        ...(question.presentation && typeof question.presentation === 'object'
          ? {
              presentation:
                question.presentation as MiniappDefinition['questions'][number]['presentation'],
            }
          : {}),
        options: question.options.map((optionCandidate) => {
          const option = record(optionCandidate, '题目选项');
          return {
            id: text(option.id, '选项编号', 256),
            label: text(option.label, '选项文字'),
            description: typeof option.description === 'string' ? option.description : '',
            asset: nullableAsset(option.asset),
          };
        }),
      };
    }),
  };
}
