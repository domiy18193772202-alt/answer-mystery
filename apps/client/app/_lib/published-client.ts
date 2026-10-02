import type { AttemptAnswerDto, AttemptResultDto } from '@answer-mystery/schemas';
import { questionPresentationSchema, worldExperienceSchema } from '@answer-mystery/schemas';
import {
  PLAYABLE_QUESTION_TYPES,
  type QuestionPresentationConfig,
  type WorldExperienceSpec,
} from '@answer-mystery/domain';
import { FORMAL_THREE_KINGDOMS_CONTENT } from './three-kingdoms-integration';
import { productionSafeCharacterAsset } from './production-character-assets';

const SLUG = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ASSET_ROOT = '/assets/gate-1b';
const GATE_5_5_ASSET_ROOT = '/assets/gate-5-5';

export interface PublishedClientOption {
  readonly asset?: string | null;
  readonly id: string;
  readonly label: string;
  readonly description: string;
}

export interface PublishedClientQuestion {
  readonly type?: string;
  readonly presentation?: QuestionPresentationConfig | null;
  readonly id: string;
  readonly prompt: string;
  readonly context: string;
  readonly helperText: string;
  readonly required: boolean;
  readonly options: readonly PublishedClientOption[];
}

export interface PublishedClientWorld {
  readonly id: string;
  readonly slug: string;
  readonly name: string;
  readonly shortDescription: string;
  readonly longDescription: string;
  readonly themeKey: string;
  readonly coverAsset: string | null;
  readonly heroAsset: string | null;
}

export interface PublishedClientTest {
  readonly experience?: WorldExperienceSpec | null;
  readonly id: string;
  readonly worldId: string;
  readonly slug: string;
  readonly name: string;
  readonly subtitle: string;
  readonly description: string;
  readonly estimatedMinutes: number;
  readonly coverAsset: string | null;
  readonly heroAsset: string | null;
  readonly locale: string;
}

export interface PublishedClientDefinition {
  readonly publicationId: string;
  readonly publicationVersion: number;
  readonly testVersionId: string;
  readonly modelVersionId: string;
  readonly resultTemplateVersionId: string;
  readonly world: PublishedClientWorld;
  readonly test: PublishedClientTest;
  readonly questions: readonly PublishedClientQuestion[];
}

export interface PublishedCatalogEntry {
  readonly publicationId: string;
  readonly publicationVersion: number;
  readonly world: PublishedClientWorld;
  readonly test: PublishedClientTest;
  readonly questionCount: number;
  readonly availability: 'available';
}

export interface RuntimeWorld {
  readonly id: string;
  readonly slug: string;
  readonly testSlug: string | null;
  readonly path: string;
  readonly className: string;
  readonly index: string;
  readonly title: string;
  readonly shortTitle: string;
  readonly question: string;
  readonly description: string;
  readonly longDescription: string;
  readonly image: string;
  readonly imageAlt: string;
  readonly accent: string;
  readonly questionCount: string;
  readonly duration: string;
  readonly status: string;
  readonly available: boolean;
}

export interface PublishedAnswerRecordItem {
  readonly questionId: string;
  readonly question: string;
  readonly code: string;
  readonly option: string;
}

/** Resolve a catalog world for world, test and archive routes in one place. */
export function runtimeWorldForPath(
  worlds: readonly RuntimeWorld[],
  path: string,
  selectedTestSlug: string,
): RuntimeWorld | undefined {
  const worldSlug = worldSlugFromPath(path),
    testSlug = testSlugFromPath(path);
  return (
    worlds.find((world) => world.path === path) ??
    worlds.find((world) => world.slug === worldSlug) ??
    worlds.find((world) => world.testSlug === testSlug) ??
    worlds.find((world) => world.testSlug === selectedTestSlug) ??
    worlds.find((world) => world.slug === 'three-kingdoms') ??
    worlds[0]
  );
}

type ThemePresentation = {
  readonly accent: string;
  readonly background: string;
  readonly foreground: string;
  readonly symbol: string;
  readonly composition?: 'tactical';
  readonly image?: string;
  readonly imageAlt?: string;
};

const THEME_PRESENTATIONS: Readonly<Record<string, ThemePresentation>> = {
  'echo-threshold': {
    accent: '#b44837',
    background: '#17120f',
    foreground: '#d9b47b',
    symbol: '策',
    image: `${ASSET_ROOT}/world-three-kingdoms-threshold.png`,
    imageAlt: '从三国城门望向远处山川与城池，一位人物站在门槛前',
  },
  'shanhai-ink-jade': {
    accent: '#3d7568',
    background: '#0c2522',
    foreground: '#b7d4bd',
    symbol: '山',
    image: `${GATE_5_5_ASSET_ROOT}/world-shanhai-editorial.webp`,
    imageAlt: '墨青山谷与层叠薄雾间，一只巨大的原创灵鸟掠过山海秘境上空',
  },
  'journey-west-saffron-cloud': {
    accent: '#a6632d',
    background: '#342014',
    foreground: '#f0c77d',
    symbol: '行',
    image: `${GATE_5_5_ASSET_ROOT}/world-journey-west-editorial.webp`,
    imageAlt: '赭金峡谷的云海石阶通向远方天门，几位旅人踏上西游远征',
  },
  'honor-tactical-cyan': {
    accent: '#65c9e0',
    background: '#081922',
    foreground: '#e0c078',
    symbol: '阵',
    composition: 'tactical',
  },
  'jianghu-night-tea': {
    accent: '#6f563e',
    background: '#181714',
    foreground: '#d7c4a4',
    symbol: '侠',
    image: `${GATE_5_5_ASSET_ROOT}/world-jianghu-editorial.webp`,
    imageAlt: '雨夜江面映出临水驿站的暖灯，一位行旅者停在江湖岸边',
  },
  'afterlight-signal-amber': {
    accent: '#b97835',
    background: '#1b211f',
    foreground: '#e2ba70',
    symbol: '灯',
    image: `${GATE_5_5_ASSET_ROOT}/world-afterlight-editorial.webp`,
    imageAlt: '风暴后的城市迎来金色余晖，幸存者在屋顶修复信标与花园',
  },
  'greek-aegean-marble': {
    accent: '#5b868c',
    background: '#17313a',
    foreground: '#d7e1d5',
    symbol: 'Ω',
    image: `${ASSET_ROOT}/world-greek-threshold.png`,
    imageAlt: '爱琴海边的石质神殿门庭，一位人物望向远方岛屿',
  },
};

const DEFAULT_PRESENTATION: ThemePresentation = {
  accent: '#77624c',
  background: '#1d1a17',
  foreground: '#d7c6ad',
  symbol: '秘',
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function boundedText(value: unknown, maximum = 4096): string | null {
  return typeof value === 'string' && value.length > 0 && value.length <= maximum ? value : null;
}

function nullableText(value: unknown): string | null | undefined {
  if (value === null) return null;
  return boundedText(value, 2048) ?? undefined;
}

function positiveInteger(value: unknown, maximum = 1_000_000): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 && value <= maximum
    ? value
    : null;
}

// Question/option sortOrder is 0-based in the authoring graph (0..n-1), so zero is a valid
// ordering value while negative integers and non-integers are not.
function sortOrderInteger(value: unknown, maximum = 10_000): number | null {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= maximum
    ? value
    : null;
}

function parseWorld(value: unknown): PublishedClientWorld | null {
  if (!isRecord(value)) return null;
  const id = boundedText(value.id, 256);
  const slug = boundedText(value.slug, 128);
  const name = boundedText(value.name, 256);
  const shortDescription = boundedText(value.shortDescription);
  const longDescription = boundedText(value.longDescription);
  const themeKey = boundedText(value.themeKey, 128);
  const coverAsset = nullableText(value.coverAsset);
  const heroAsset = nullableText(value.heroAsset);
  if (
    !id ||
    !slug ||
    !SLUG.test(slug) ||
    !name ||
    !shortDescription ||
    !longDescription ||
    !themeKey ||
    coverAsset === undefined ||
    heroAsset === undefined
  ) {
    return null;
  }
  return {
    id,
    slug,
    name,
    shortDescription,
    longDescription,
    themeKey,
    coverAsset,
    heroAsset,
  };
}

function parseTest(value: unknown): PublishedClientTest | null {
  if (!isRecord(value)) return null;
  const experience =
    value.experience == null ? undefined : worldExperienceSchema.safeParse(value.experience);
  if (experience && !experience.success) return null;
  const id = boundedText(value.id, 256);
  const worldId = boundedText(value.worldId, 256);
  const slug = boundedText(value.slug, 128);
  const name = boundedText(value.name, 256);
  const subtitle = boundedText(value.subtitle, 1024);
  const description = boundedText(value.description);
  const estimatedMinutes = positiveInteger(value.estimatedMinutes, 120);
  const coverAsset = nullableText(value.coverAsset);
  const heroAsset = nullableText(value.heroAsset);
  const locale = boundedText(value.locale, 32);
  if (
    !id ||
    !worldId ||
    !slug ||
    !SLUG.test(slug) ||
    !name ||
    !subtitle ||
    !description ||
    !estimatedMinutes ||
    coverAsset === undefined ||
    heroAsset === undefined ||
    !locale
  ) {
    return null;
  }
  return {
    id,
    worldId,
    slug,
    name,
    subtitle,
    description,
    estimatedMinutes,
    ...(experience?.success ? { experience: experience.data } : {}),
    coverAsset,
    heroAsset,
    locale,
  };
}

function parseQuestions(value: unknown): readonly PublishedClientQuestion[] | null {
  if (!Array.isArray(value) || value.length === 0 || value.length > 128) return null;
  const questionIds = new Set<string>();
  const optionIds = new Set<string>();
  const questions: Array<PublishedClientQuestion & { readonly sortOrder: number }> = [];
  for (const candidate of value) {
    if (
      !isRecord(candidate) ||
      !PLAYABLE_QUESTION_TYPES.includes(candidate.type as (typeof PLAYABLE_QUESTION_TYPES)[number])
    )
      return null;
    const presentation =
      candidate.presentation == null
        ? undefined
        : questionPresentationSchema.safeParse(candidate.presentation);
    if (presentation && !presentation.success) return null;
    const id = boundedText(candidate.id, 256);
    const prompt = boundedText(candidate.prompt, 4096);
    const context = boundedText(candidate.context, 4096);
    const helperText = typeof candidate.helperText === 'string' ? candidate.helperText : null;
    const sortOrder = sortOrderInteger(candidate.sortOrder);
    if (
      !id ||
      questionIds.has(id) ||
      !prompt ||
      !context ||
      helperText === null ||
      helperText.length > 4096 ||
      typeof candidate.required !== 'boolean' ||
      sortOrder === null ||
      !Array.isArray(candidate.options) ||
      candidate.options.length < 2 ||
      candidate.options.length > 12
    ) {
      return null;
    }
    questionIds.add(id);
    const options: Array<PublishedClientOption & { readonly sortOrder: number }> = [];
    for (const optionCandidate of candidate.options) {
      if (!isRecord(optionCandidate)) return null;
      const optionId = boundedText(optionCandidate.id, 256);
      const label = boundedText(optionCandidate.label, 4096);
      const description =
        typeof optionCandidate.description === 'string' ? optionCandidate.description : null;
      const optionSortOrder = sortOrderInteger(optionCandidate.sortOrder);
      if (
        !optionId ||
        optionIds.has(optionId) ||
        !label ||
        description === null ||
        description.length > 4096 ||
        optionSortOrder === null
      ) {
        return null;
      }
      optionIds.add(optionId);
      const safeAsset =
        typeof optionCandidate.asset === 'string'
          ? productionSafeCharacterAsset(optionCandidate.asset)
          : null;
      options.push({
        id: optionId,
        label,
        description,
        sortOrder: optionSortOrder,
        ...(safeAsset ? { asset: safeAsset } : {}),
      });
    }
    questions.push({
      id,
      type: candidate.type as string,
      ...(presentation?.success ? { presentation: presentation.data } : {}),
      prompt,
      context,
      helperText,
      required: candidate.required,
      sortOrder,
      options: options
        .sort((left, right) => left.sortOrder - right.sortOrder)
        .map(({ sortOrder: _sortOrder, ...option }) => {
          void _sortOrder;
          return option;
        }),
    });
  }
  return questions
    .sort((left, right) => left.sortOrder - right.sortOrder)
    .map(({ sortOrder: _sortOrder, ...question }) => {
      void _sortOrder;
      return question;
    });
}

export function parsePublishedDefinitionResponse(value: unknown): PublishedClientDefinition | null {
  if (!isRecord(value) || value.ok !== true || !isRecord(value.definition)) return null;
  const definition = value.definition;
  if (
    !isRecord(definition.publication) ||
    !isRecord(definition.testVersion) ||
    !isRecord(definition.modelVersion) ||
    !isRecord(definition.resultTemplateVersion) ||
    !isRecord(definition.testVersion.snapshot)
  ) {
    return null;
  }
  const publicationId = boundedText(definition.publication.id, 256);
  const publicationVersion = positiveInteger(definition.publication.versionNumber);
  const testVersionId = boundedText(definition.testVersion.id, 256);
  const modelVersionId = boundedText(definition.modelVersion.id, 256);
  const resultTemplateVersionId = boundedText(definition.resultTemplateVersion.id, 256);
  const world = parseWorld(definition.testVersion.snapshot.world);
  const test = parseTest(definition.testVersion.snapshot.test);
  const questions = parseQuestions(definition.testVersion.snapshot.questions);
  if (
    !publicationId ||
    !publicationVersion ||
    !testVersionId ||
    !modelVersionId ||
    !resultTemplateVersionId ||
    !world ||
    !test ||
    test.id !== definition.testVersion.testId ||
    test.worldId !== world.id ||
    !questions
  ) {
    return null;
  }
  return {
    publicationId,
    publicationVersion,
    testVersionId,
    modelVersionId,
    resultTemplateVersionId,
    world,
    test,
    questions,
  };
}

function parseCatalogEntry(value: unknown): PublishedCatalogEntry | null {
  if (!isRecord(value) || value.availability !== 'available') return null;
  const publicationId = boundedText(value.publicationId, 256);
  const publicationVersion = positiveInteger(value.publicationVersion);
  const world = parseWorld(value.world);
  const test = parseTest(value.test);
  const questionCount = positiveInteger(value.questionCount, 128);
  return publicationId &&
    publicationVersion &&
    world &&
    test &&
    test.worldId === world.id &&
    questionCount
    ? {
        publicationId,
        publicationVersion,
        world,
        test,
        questionCount,
        availability: 'available',
      }
    : null;
}

export function parsePublishedCatalogResponse(
  value: unknown,
): readonly PublishedCatalogEntry[] | null {
  if (
    !isRecord(value) ||
    value.ok !== true ||
    !Array.isArray(value.catalog) ||
    value.catalog.length > 100
  ) {
    return null;
  }
  const entries = value.catalog.map(parseCatalogEntry);
  if (entries.some((entry) => entry === null)) return null;
  const parsed = entries as PublishedCatalogEntry[];
  if (
    new Set(parsed.map((entry) => entry.publicationId)).size !== parsed.length ||
    new Set(parsed.map((entry) => entry.world.slug)).size !== parsed.length ||
    new Set(parsed.map((entry) => entry.test.slug)).size !== parsed.length
  ) {
    return null;
  }
  return parsed;
}

function xmlDataUri(presentation: ThemePresentation): string {
  const tacticalDefs =
    presentation.composition === 'tactical'
      ? `<pattern id="grid" width="72" height="72" patternUnits="userSpaceOnUse"><path d="M72 0H0V72" fill="none" stroke="${presentation.accent}" stroke-opacity=".14"/></pattern><filter id="glow"><feGaussianBlur stdDeviation="9" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>`
      : '';
  const tacticalComposition =
    presentation.composition === 'tactical'
      ? `<rect x="66" y="66" width="1068" height="768" rx="34" fill="url(#grid)" stroke="${presentation.foreground}" stroke-opacity=".28"/><g fill="none" stroke-linecap="round"><path d="M170 690L390 478L585 590L817 232L1040 386" stroke="${presentation.accent}" stroke-width="8" stroke-opacity=".62" filter="url(#glow)"/><path d="M196 258L404 360L624 214L832 466L1045 636" stroke="${presentation.foreground}" stroke-width="3" stroke-opacity=".42"/></g><g fill="${presentation.background}" stroke="${presentation.foreground}" stroke-width="5"><circle cx="170" cy="690" r="14"/><circle cx="390" cy="478" r="14"/><circle cx="585" cy="590" r="14"/><circle cx="817" cy="232" r="14"/><circle cx="1040" cy="386" r="14"/></g><g transform="translate(824 486)" fill="none" stroke="${presentation.accent}"><circle r="218" stroke-opacity=".26"/><circle r="166" stroke-opacity=".18"/><path d="M0-254V254M-254 0H254" stroke-opacity=".16"/><path d="M0-132L132 0L0 132L-132 0Z" stroke-width="3" stroke-opacity=".48"/></g>`
      : '';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 900"><defs><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".7" numOctaves="3" seed="7"/><feColorMatrix values="1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 .16 0"/></filter><radialGradient id="g" cx="72%" cy="18%" r="82%"><stop stop-color="${presentation.accent}" stop-opacity=".62"/><stop offset=".48" stop-color="${presentation.background}" stop-opacity=".76"/><stop offset="1" stop-color="${presentation.background}"/></radialGradient>${tacticalDefs}</defs><rect width="1200" height="900" fill="url(#g)"/><g fill="none" stroke="${presentation.foreground}" stroke-opacity=".19"><path d="M-90 170C210 40 330 280 600 145s430-70 700 100"/><path d="M-80 330C170 205 385 430 650 280s410-35 650 120"/><path d="M-70 520C235 350 420 625 720 455s390-45 620 125"/><path d="M-70 710C260 515 500 790 805 625s350-25 560 110"/></g>${tacticalComposition}<circle cx="855" cy="350" r="214" fill="none" stroke="${presentation.foreground}" stroke-opacity=".14" stroke-width="2"/><text x="855" y="455" fill="${presentation.foreground}" fill-opacity=".72" font-family="serif" font-size="330" text-anchor="middle">${presentation.symbol}</text><rect width="1200" height="900" filter="url(#n)" opacity=".22"/></svg>`;
  return `data:image/svg+xml,${encodeURIComponent(svg)}`;
}

function presentationFor(world: PublishedClientWorld): ThemePresentation {
  return (
    THEME_PRESENTATIONS[world.themeKey] ??
    (world.slug === 'three-kingdoms' ? THEME_PRESENTATIONS['echo-threshold'] : undefined) ??
    DEFAULT_PRESENTATION
  );
}

function worldOrder(slug: string): number {
  return (
    [
      'three-kingdoms',
      'shanhai',
      'journey-west',
      'honor-of-kings',
      'afterlight',
      'greek-myth',
      'jianghu',
    ].indexOf(slug) + 1 || 99
  );
}

export function runtimeWorldFromCatalog(
  entry: PublishedCatalogEntry,
  fallbackIndex = 0,
): RuntimeWorld {
  const presentation = presentationFor(entry.world);
  const order = worldOrder(entry.world.slug);
  const publishedImage = [entry.test.heroAsset, entry.world.heroAsset].find((asset) =>
    asset?.startsWith('/assets/'),
  );
  const safePublishedImage = productionSafeCharacterAsset(publishedImage);
  return {
    id: entry.world.id,
    slug: entry.world.slug,
    testSlug: entry.test.slug,
    path: `/world/${entry.world.slug}`,
    className: `world--${entry.world.themeKey.replace(/[^a-z0-9-]/g, '-')}`,
    index: `WORLD ${String(order === 99 ? fallbackIndex + 1 : order).padStart(2, '0')}`,
    title: entry.world.name,
    shortTitle: entry.world.name.replace(/秘境$/, ''),
    question: entry.test.name,
    description: entry.world.shortDescription,
    longDescription: entry.world.longDescription,
    image: safePublishedImage ?? presentation.image ?? xmlDataUri(presentation),
    imageAlt: safePublishedImage
      ? `${entry.world.name}已发布的世界主题画面`
      : (presentation.imageAlt ??
        `${entry.world.name}的主题视觉，以${presentation.symbol}字、层叠线条与纹理构成`),
    accent: presentation.accent,
    questionCount: `${entry.questionCount} 道选择`,
    duration: `约 ${entry.test.estimatedMinutes} 分钟`,
    status: '可探索',
    available: true,
  };
}

export function sortRuntimeWorlds(worlds: readonly RuntimeWorld[]): readonly RuntimeWorld[] {
  return [...worlds].sort((left, right) => {
    const order = worldOrder(left.slug) - worldOrder(right.slug);
    return order || left.title.localeCompare(right.title, 'zh-CN');
  });
}

export function canonicalPublishedDefinition(): PublishedClientDefinition {
  const content = FORMAL_THREE_KINGDOMS_CONTENT;
  return {
    publicationId: 'canonical-three-kingdoms-publication-v1',
    publicationVersion: 1,
    testVersionId: content.versions.testVersion,
    modelVersionId: content.versions.modelVersion,
    resultTemplateVersionId: content.versions.resultTemplateVersion,
    world: {
      id: content.versions.worldId,
      slug: 'three-kingdoms',
      name: content.world.displayName,
      shortDescription: content.world.description,
      longDescription: content.world.description,
      themeKey: 'echo-threshold',
      coverAsset: 'gate-1b-world-three-kingdoms-threshold',
      heroAsset: 'gate-1b-world-three-kingdoms-threshold',
    },
    test: {
      id: content.versions.testId,
      worldId: content.versions.worldId,
      slug: 'three-kingdoms',
      name: content.test.displayName,
      subtitle: '十二次乱世抉择',
      description: content.test.introduction,
      estimatedMinutes: 4,
      coverAsset: 'gate-1b-world-three-kingdoms-threshold',
      heroAsset: 'gate-1b-world-three-kingdoms-threshold',
      locale: 'zh-CN',
    },
    questions: content.test.questions.map((question) => ({
      id: question.questionId,
      prompt: question.prompt,
      context: question.scene,
      helperText: '',
      required: question.required,
      options: question.options.map((option) => ({
        id: option.optionId,
        label: option.text,
        description: '',
      })),
    })),
  };
}

export function canonicalCatalogEntry(): PublishedCatalogEntry {
  const definition = canonicalPublishedDefinition();
  return {
    publicationId: definition.publicationId,
    publicationVersion: definition.publicationVersion,
    world: definition.world,
    test: definition.test,
    questionCount: definition.questions.length,
    availability: 'available',
  };
}

export function resultVisualForWorld(
  world: RuntimeWorld,
  result: Pick<AttemptResultDto, 'characterId' | 'displayName' | 'portraitAsset'>,
): { readonly image: string; readonly imageAlt: string } {
  if (result.portraitAsset?.startsWith('/assets/gate-7/')) {
    const portraitAsset = productionSafeCharacterAsset(result.portraitAsset);
    if (portraitAsset)
      return { image: portraitAsset, imageAlt: `${result.displayName}的独立人物画面` };
  }
  if (
    result.characterId === 'zhuge-liang' ||
    result.portraitAsset === 'gate-1b-zhuge-liang-luminous-relief'
  ) {
    return {
      image: `${ASSET_ROOT}/zhuge-liang-luminous-relief.png`,
      imageAlt: '诸葛亮边光层叠半剪影，羽扇与高冠形成清晰轮廓',
    };
  }
  return {
    image: world.image,
    imageAlt: `${result.displayName}的${world.title}身份结果，以该世界的主题门庭作为背景`,
  };
}

const THEME_KEY_BY_WORLD_SLUG: Readonly<Record<string, string>> = {
  'three-kingdoms': 'echo-threshold',
  shanhai: 'shanhai-ink-jade',
  'journey-west': 'journey-west-saffron-cloud',
  jianghu: 'jianghu-night-tea',
  afterlight: 'afterlight-signal-amber',
  'greek-myth': 'greek-aegean-marble',
};

export function archivedResultVisual(
  characterId: string,
  displayName: string,
  worldIdentity: string,
  worldName: string,
  frozenPortraitAsset?: string | null,
): { readonly image: string; readonly imageAlt: string } {
  if (frozenPortraitAsset?.startsWith('/assets/gate-7/')) {
    const portraitAsset = productionSafeCharacterAsset(frozenPortraitAsset);
    if (portraitAsset) return { image: portraitAsset, imageAlt: `${displayName}的历史人物画面` };
  }
  if (characterId === 'zhuge-liang') {
    return {
      image: `${ASSET_ROOT}/zhuge-liang-luminous-relief.png`,
      imageAlt: '诸葛亮边光层叠半剪影，羽扇与高冠形成清晰轮廓',
    };
  }
  const normalized = Object.keys(THEME_KEY_BY_WORLD_SLUG).find(
    (slug) => worldIdentity === slug || worldIdentity.includes(slug),
  );
  const themeKey = normalized ? THEME_KEY_BY_WORLD_SLUG[normalized] : undefined;
  const presentation = themeKey ? THEME_PRESENTATIONS[themeKey] : DEFAULT_PRESENTATION;
  return {
    image: presentation.image ?? xmlDataUri(presentation),
    imageAlt: `${displayName}的${worldName}身份结果主题视觉`,
  };
}

export function buildPublishedAnswerRecord(
  definition: PublishedClientDefinition,
  answers: readonly AttemptAnswerDto[],
): readonly PublishedAnswerRecordItem[] {
  const answersByQuestion = new Map(answers.map((answer) => [answer.questionId, answer]));
  return definition.questions.flatMap((question) => {
    const answer = answersByQuestion.get(question.id);
    const optionId = answer?.optionId;
    if (answer?.response && !('optionId' in answer.response)) {
      const response = answer.response;
      const label = (id: string) => question.options.find((o) => o.id === id)?.label ?? id;
      const selection =
        response.type === 'slider'
          ? `${response.value}（${question.presentation?.slider?.lowLabel} — ${question.presentation?.slider?.highLabel}）`
          : response.type === 'ranking'
            ? response.optionIds.map(label).join(' → ')
            : Object.entries(response.allocations)
                .map(
                  ([id, n]) => `${label(id)} ${n}${question.presentation?.allocation?.unit ?? ''}`,
                )
                .join('；');
      return [
        {
          questionId: question.id,
          question: answer.presentationSnapshot?.prompt ?? question.prompt,
          code: response.type === 'slider' ? '位置' : response.type === 'ranking' ? '顺序' : '分配',
          option: selection,
        },
      ];
    }
    const option = question.options.find((candidate) => candidate.id === optionId);
    if (!option) return [];
    const optionIndex = question.options.findIndex((candidate) => candidate.id === option.id);
    return [
      {
        questionId: question.id,
        question: answer?.presentationSnapshot?.prompt ?? question.prompt,
        code: String.fromCharCode(65 + optionIndex),
        option: option.label,
      },
    ];
  });
}

export function testIntroPath(testSlug: string): string {
  return testSlug === 'three-kingdoms' ? '/test/intro' : `/test/${testSlug}/intro`;
}

export function testQuestionPath(testSlug: string, oneBasedIndex: number): string {
  return testSlug === 'three-kingdoms'
    ? `/test/question/${oneBasedIndex}`
    : `/test/${testSlug}/question/${oneBasedIndex}`;
}

export function resultPath(
  testSlug: string,
  chapter: 'reveal' | 'result' | 'share' = 'result',
): string {
  if (testSlug === 'three-kingdoms') {
    if (chapter === 'reveal') return '/result/reveal';
    if (chapter === 'share') return '/result/share';
    return '/result';
  }
  if (chapter === 'result') return `/result/${testSlug}`;
  return `/result/${testSlug}/${chapter}`;
}

export function testSlugFromPath(path: string): string | null {
  if (
    /^\/test\/(?:intro|question\/\d+)$/.test(path) ||
    /^\/result(?:\/(?:reveal|share))?$/.test(path)
  ) {
    return 'three-kingdoms';
  }
  return (
    /^\/test\/([a-z0-9]+(?:-[a-z0-9]+)*)\/(?:intro|question\/\d+)$/.exec(path)?.[1] ??
    /^\/result\/([a-z0-9]+(?:-[a-z0-9]+)*)(?:\/(?:reveal|share))?$/.exec(path)?.[1] ??
    null
  );
}

export function questionIndexFromPath(path: string, total: number): number | null {
  const match = /^\/test\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)?question\/(\d+)$/.exec(path);
  if (!match) return null;
  const index = Number(match[1]) - 1;
  return Number.isInteger(index) && index >= 0 && index < total ? index : null;
}

export function worldSlugFromPath(path: string): string | null {
  const slug = /^\/world\/([a-z0-9]+(?:-[a-z0-9]+)*)$/.exec(path)?.[1] ?? null;
  if (slug === 'greek') return 'greek-myth';
  return slug;
}
