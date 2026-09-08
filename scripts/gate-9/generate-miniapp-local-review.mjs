import { createHash } from 'node:crypto';
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { format, resolveConfig } from 'prettier';

const root = resolve(import.meta.dirname, '..', '..');
const calibrationPath = resolve(
  root,
  'content-calibrations/gate-8-f3/six-world-content-calibration.json',
);
const outputPath = resolve(
  root,
  'apps/wechat-miniapp/src/generated/local-review-fixtures.generated.ts',
);
const reviewAssetsRoot = resolve(root, 'apps/wechat-miniapp/src/review-assets');
const calibration = JSON.parse(readFileSync(calibrationPath, 'utf8'));
const expectedCounts = new Map([
  ['three-kingdoms', 18],
  ['shanhai', 15],
  ['journey-west', 16],
  ['honor-of-kings', 16],
  ['afterlight', 20],
  ['greek-myth', 15],
]);
const themePresentation = {
  'echo-threshold': { accent: '#b44837', symbol: '策' },
  'shanhai-ink-jade': { accent: '#3d7568', symbol: '山' },
  'journey-west-saffron-cloud': { accent: '#a6632d', symbol: '行' },
  'honor-tactical-cyan': { accent: '#497b80', symbol: '阵' },
  'afterlight-signal-amber': { accent: '#b97835', symbol: '灯' },
  'greek-aegean-marble': { accent: '#5b868c', symbol: 'Ω' },
};

function bounded(values, count, fallback) {
  const selected = values
    .filter((value) => typeof value === 'string' && value.trim())
    .slice(0, count);
  while (selected.length < count) selected.push(fallback);
  return selected;
}

function copyRegisteredPortrait(pack, character) {
  const asset = pack.assets.find((candidate) => candidate.id === character.portraitAsset);
  if (!asset || asset.kind !== 'image' || !/^\/assets\/gate-7\/[a-z0-9-]+\.webp$/.test(asset.url)) {
    throw new Error(`Missing registered Gate 7 portrait for ${character.id}`);
  }
  const relativeAssetPath = asset.url.slice('/assets/'.length);
  const sourcePath = resolve(root, 'apps/client/public/assets', relativeAssetPath);
  const destinationPath = resolve(reviewAssetsRoot, relativeAssetPath);
  mkdirSync(dirname(destinationPath), { recursive: true });
  copyFileSync(sourcePath, destinationPath);
  return asset.url;
}

function fixtureFor(calibrated) {
  const packPath = resolve(root, `content-packs/gate-7/${calibrated.key}.content-pack.json`);
  const pack = JSON.parse(readFileSync(packPath, 'utf8'));
  const expected = expectedCounts.get(calibrated.key);
  if (!expected || calibrated.questions.length !== expected) {
    throw new Error(`Unexpected ${calibrated.key} question count`);
  }
  const primary =
    pack.characters.find((character) => character.status === 'active') ?? pack.characters[0];
  if (!primary?.profile || !primary.resultTemplate) {
    throw new Error(`Missing local review character for ${calibrated.key}`);
  }
  const portraitAsset = copyRegisteredPortrait(pack, primary);
  const related = pack.characters
    .filter((character) => character.id !== primary.id && character.status === 'active')
    .slice(0, 3);
  const presentation = themePresentation[pack.world.themeKey] ?? {
    accent: '#8f7554',
    symbol: '秘',
  };
  const reasons = bounded(
    [...primary.profile.strengths, ...primary.profile.values],
    3,
    '在具体选择里保持自己的判断。',
  );
  const blindSpots = bounded(primary.profile.blindSpots, 2, '人物自身也有需要继续理解的局限。');
  const events = primary.profile.representativeEvents.slice(0, 3);
  return {
    definition: {
      publicationId: `local-review.${calibrated.key}`,
      publicationVersion: 1,
      testVersionId: calibrated.nextContentVersion,
      modelVersionId: 'server-only-not-bundled',
      resultTemplateVersionId: `local-review.${calibrated.key}.result-layout`,
      world: {
        id: pack.world.id,
        slug: pack.world.slug,
        name: pack.world.name,
        shortDescription: pack.world.shortDescription,
        longDescription: pack.world.longDescription,
        themeKey: pack.world.themeKey,
        accent: presentation.accent,
        symbol: presentation.symbol,
        testSlug: pack.test.slug,
        testName: pack.test.name,
        questionCount: calibrated.questions.length,
        estimatedMinutes: calibrated.testValue.estimatedMinutes,
        coverAsset: null,
      },
      test: {
        id: pack.test.id,
        slug: pack.test.slug,
        name: pack.test.name,
        subtitle: calibrated.testValue.subtitle,
        description: calibrated.testValue.description,
        estimatedMinutes: calibrated.testValue.estimatedMinutes,
        experience: calibrated.testValue.experience,
      },
      questions: calibrated.questions.map((question) => ({
        id: question.id,
        type: question.type,
        prompt: question.prompt,
        context: question.context,
        helperText: question.helperText,
        required: question.required,
        presentation: question.presentation,
        options: question.options.map((option) => ({
          id: option.id,
          label: option.label,
          description: option.description,
          asset: null,
        })),
      })),
    },
    result: {
      characterId: primary.id,
      displayName: primary.name,
      similarity: 0,
      displaySimilarity: 0,
      fourKeywords: primary.profile.keywords,
      oneLineResult: primary.resultTemplate.tagline,
      threeReasons: reasons,
      characterTitle: primary.shortTitle,
      shareLine: primary.resultTemplate.shareLine,
      portraitAsset,
    },
    projection: {
      why: reasons.map((reason, index) => ({
        id: `local-why-${index + 1}`,
        title: reason,
        explanation:
          events[index]?.description ??
          '这里展示结果叙事的版式；接入开发后端后，会换成由本次真实作答形成的具体解释。',
      })),
      differences: [
        {
          id: 'local-difference-1',
          title: '真正相似，也不等于完全一样',
          explanation: `${primary.name}也有「${blindSpots[0]}」的一面；正式联调时，这里会改为你与人物之间的具体差异。`,
        },
        {
          id: 'local-difference-2',
          title: '做法的分寸会留下不同轨迹',
          explanation: `${primary.name}可能「${blindSpots[1]}」；正式结果会依据你的答案说明你是否走向另一种做法。`,
        },
        {
          id: 'local-difference-3',
          title: '固定预览不替你下结论',
          explanation: '本地审查模式不运行匹配算法，因此不会把示例差异冒充为你的真实结果。',
        },
      ],
      relatedCharacters: related.map((character) => ({
        id: character.id,
        displayName: character.name,
        identityLine: character.profile.identityLine,
        keywords: character.profile.keywords,
      })),
    },
    characterProfile: {
      biographySummary: primary.profile.biographySummary,
      strengths: primary.profile.strengths,
      blindSpots: primary.profile.blindSpots,
      values: primary.profile.values,
      representativeEvents: primary.profile.representativeEvents.map(({ title, description }) => ({
        title,
        description,
      })),
    },
  };
}

if (
  calibration.schemaVersion !== 1 ||
  calibration.gate !== 'GATE_8_F3_SIX_WORLD_CONTENT_CALIBRATION_MEGA'
) {
  throw new Error('Unexpected Gate 8 calibration input');
}

const fixtures = calibration.worlds.map(fixtureFor);
const totalQuestions = fixtures.reduce(
  (sum, fixture) => sum + fixture.definition.questions.length,
  0,
);
if (fixtures.length !== 6 || totalQuestions !== 100) {
  throw new Error(
    `Expected 6 worlds and 100 questions, received ${fixtures.length}/${totalQuestions}`,
  );
}

const serialized = JSON.stringify(fixtures, null, 2);
for (const forbidden of ['"weights"', '"globalVector"', '"localVector"', '"dimensionWeights"']) {
  if (serialized.includes(forbidden)) throw new Error(`Forbidden field leaked: ${forbidden}`);
}
const sourceSha256 = createHash('sha256').update(readFileSync(calibrationPath)).digest('hex');
const source = `/* Generated by scripts/gate-9/generate-miniapp-local-review.mjs.\n * Source calibration SHA-256: ${sourceSha256}\n * Display content only: no scoring weights, character vectors, or aggregation logic.\n */\nimport type { LocalReviewFixture } from '../contracts';\n\nexport const LOCAL_REVIEW_FIXTURES = ${serialized} as const satisfies readonly LocalReviewFixture[];\n`;
const prettierConfig = (await resolveConfig(outputPath)) ?? {};
mkdirSync(dirname(outputPath), { recursive: true });
writeFileSync(
  outputPath,
  await format(source, { ...prettierConfig, filepath: outputPath }),
  'utf8',
);
console.log(`Generated ${fixtures.length} worlds / ${totalQuestions} questions at ${outputPath}`);
