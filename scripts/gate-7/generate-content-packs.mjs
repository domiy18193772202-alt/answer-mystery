import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { GLOBALS, ALIASES } from './authoring.mjs';
import { WORLD_SPECS } from './world-specs.mjs';

const directory = new URL('../../content-packs/gate-7/', import.meta.url);
await mkdir(directory, { recursive: true });
const sourceAssets = JSON.parse(await readFile(new URL('source-assets.json', directory), 'utf8'));
const assetsById = new Map(sourceAssets.map((a) => [a.id, a]));
const createdAt = '2026-08-28T09:00:00.000Z';
const stableJson = (value) =>
  value === null || typeof value !== 'object'
    ? JSON.stringify(value)
    : Array.isArray(value)
      ? `[${value.map(stableJson).join(',')}]`
      : `{${Object.entries(value)
          .filter(([, v]) => v !== undefined)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([k, v]) => `${JSON.stringify(k)}:${stableJson(v)}`)
          .join(',')}}`;
const hash = (value) => 'sha256:' + createHash('sha256').update(stableJson(value)).digest('hex');
const manifest = [];
const helper = {
  'single-choice': '选择此刻更自然的一项；每种做法都有代价。',
  binary: '两种做法只能先做一种；不是判断对错。',
  'image-choice': '图像辅助想象；文字提供同等信息，不考辨认知识。',
  slider: '拖动选择连续位置，然后保存；两端都不是标准答案。',
  ranking: '把全部事项从最优先排到最后，再保存次序。',
  allocation: '按显示的总量分完全部资源，再保存分配。',
};
for (const [worldIndex, spec] of WORLD_SPECS.entries()) {
  const rawQuestions = (await import(`./questions-${spec.key}.mjs`)).default;
  const rawCharacters = (await import(`./characters-${spec.key}.mjs`)).default;
  if (rawQuestions.length !== spec.count) throw new Error(`${spec.key}: question count drift`);
  const testId = `test.gate7.${spec.key}.main`;
  const cid = (id) => `character.gate7.${spec.key}.${id}`;
  const aid = (id) => `asset.gate7.${id}`;
  const localDimensions = spec.locals.map(([stableKey, label, lowLabel, highLabel], sortOrder) => ({
    id: `dimension.gate7.${spec.key}.${stableKey}`,
    testId,
    stableKey,
    label,
    lowLabel,
    highLabel,
    modelWeight: 1.15,
    sortOrder,
  }));
  const globalDimensions = GLOBALS.map(([id, label, lowLabel, highLabel], sortOrder) => ({
    id,
    label,
    lowLabel,
    highLabel,
    sortOrder,
    readOnly: true,
  }));
  const aliases = Object.fromEntries([
    ...GLOBALS.map(([id], i) => [ALIASES[i], id]),
    ...localDimensions.map((d, i) => [`l${i}`, d.id]),
  ]);
  const dimensionWeights = [
    ...GLOBALS.map(([dimensionId]) => ({ dimensionId, weight: 1 })),
    ...localDimensions.map((d) => ({ dimensionId: d.id, weight: d.modelWeight })),
  ];
  const acts = spec.acts.map(([id, title, introduction, startQuestion, endQuestion]) => ({
    id,
    title,
    introduction,
    startQuestion,
    endQuestion,
  }));
  const questions = rawQuestions.map((raw, index) => {
    const id = `question.gate7.${spec.key}.q${String(index + 1).padStart(2, '0')}`;
    const options = raw.options.map((option, oi) => {
      const optionId = `${id}.o${oi + 1}`;
      const signals = option.signals.split(',').map((part) => {
        const [alias, value] = part.split(':');
        if (!aliases[alias] || !Number.isFinite(Number(value)))
          throw new Error(`Invalid signal ${part} in ${id}`);
        return { optionId, dimensionId: aliases[alias], weight: Number(value) };
      });
      if (new Set(signals.map((s) => s.dimensionId)).size !== signals.length)
        throw new Error(`Duplicate signal in ${optionId}`);
      return {
        id: optionId,
        questionId: id,
        stableKey: `q${index + 1}-o${oi + 1}`,
        sortOrder: oi,
        label: option.label,
        description: '',
        asset: option.image && assetsById.has(option.image) ? aid(option.image) : null,
        weights: signals,
      };
    });
    const presentation = {
      version: 1,
      actId: acts.find((a) => index + 1 >= a.startQuestion && index + 1 <= a.endQuestion).id,
      sceneKind: raw.decisionStructure,
      decisionStructure: raw.decisionStructure,
      ...(raw.slider ? { slider: raw.slider } : {}),
      ...(raw.type === 'ranking'
        ? { ranking: { multipliers: options.map((_, i) => 2 ** (options.length - i - 1)) } }
        : {}),
      ...(raw.allocation ? { allocation: raw.allocation } : {}),
      ...(raw.effects || raw.variants
        ? {
            branch: {
              effects: (raw.effects ?? []).map((delta, i) => ({ optionId: options[i].id, delta })),
              variants: raw.variants ?? [],
            },
          }
        : {}),
    };
    return {
      id,
      testId,
      stableKey: `q${index + 1}`,
      sortOrder: index,
      type: raw.type,
      presentation,
      prompt: raw.prompt,
      context: raw.context,
      helperText: helper[raw.type],
      required: true,
      questionWeight: 1,
      options,
    };
  });
  const questionTypeMix = questions.reduce(
    (mix, q) => ((mix[q.type] = (mix[q.type] ?? 0) + 1), mix),
    {},
  );
  const experience = {
    schemaVersion: 1,
    worldId: spec.worldId,
    thesis: spec.thesis,
    acts,
    questionCount: questions.length,
    questionTypeMix,
    localDimensions: localDimensions.map((d) => d.stableKey),
    scenarioGrammar: spec.grammar,
    shareCardLanguage: spec.share,
    genderPreferenceMode: spec.mode ?? 'enabled',
    minPreferredGenderCandidates: 6,
    initialBranchState: spec.initial ?? {},
    contentVersion: `gate7.${spec.key}.v${spec.contentRevision ?? 1}`,
    ...(spec.predecessor ? { predecessorTestId: spec.predecessor } : {}),
    reveal: {
      version: 1,
      id: `reveal.gate7.${spec.key}.v1`,
      motif: spec.motif,
      opening: spec.opening,
      phases: spec.phases,
      durationMs: spec.duration,
      accent: spec.colors[0],
      secondary: spec.colors[1],
      background: spec.colors[2],
    },
  };
  const characters = rawCharacters.map((raw, index) => {
    if (raw.vector.length !== GLOBALS.length + localDimensions.length)
      throw new Error(`${raw.id}: vector dimensions do not match world`);
    if (raw.biography.length < 80)
      throw new Error(`${raw.id}: biography has only ${raw.biography.length} characters`);
    const id = cid(raw.id),
      ready = assetsById.has(raw.id);
    const segments = raw.art.split(';').map((s) => s.trim());
    if (segments.length !== 8)
      throw new Error(`${id}: expected eight individual art direction sections`);
    const [pose, silhouette, costumeMass, prop, background, lighting, cameraAngle, composition] =
      segments;
    const dimensions = [
      ...globalDimensions.map((d) => ({ ...d, stableKey: d.id })),
      ...localDimensions,
    ];
    const traitDimensions = Object.fromEntries(
      dimensions.map((d, i) => [
        d.stableKey,
        [
          raw.vector[i] < 45
            ? `更重视${d.lowLabel}`
            : raw.vector[i] > 55
              ? `更重视${d.highLabel}`
              : `兼顾${d.lowLabel}与${d.highLabel}`,
        ],
      ]),
    );
    const traits = [...new Set([...raw.traits, ...Object.values(traitDimensions).flat()])];
    const profile = {
      schemaVersion: 1,
      characterId: id,
      worldId: spec.worldId,
      displayName: raw.name,
      aliases: raw.aliases ?? [],
      resultTitle: raw.title,
      identityLine: raw.identity,
      faction: raw.faction ?? raw.identity.split('；')[0],
      speciesOrType: raw.species ?? (spec.mode === 'notApplicable' ? '神话生灵' : '人类／文学人物'),
      genderPresentation: raw.gender,
      genderPreferenceEligibility:
        raw.gender === 'male' ? ['preferMale'] : raw.gender === 'female' ? ['preferFemale'] : [],
      sourceLens: raw.source.lens,
      sourceNotes: [
        { reference: raw.source.reference, url: raw.source.url, note: raw.source.note },
      ],
      biographySummary: raw.biography,
      representativeEvents: raw.events.map((e) => ({
        ...e,
        sourceReference: raw.source.reference,
      })),
      traits,
      strengths: raw.strengths,
      blindSpots: raw.blindSpots,
      values: raw.values,
      relationships: raw.relationships ?? [raw.identity],
      keywords: raw.traits.slice(0, 4),
      traitDimensions,
      freeResultSummary: raw.biography,
      premiumHooks: [
        `围绕「${raw.strengths[0]}」的情境练习`,
        `辨认「${raw.blindSpots[0]}」何时出现`,
      ],
      visualDirection: {
        version: 1,
        pose,
        silhouette,
        bodyShape: silhouette,
        costumeMass,
        signatureProps: [prop],
        backgroundSymbols: [background],
        lighting,
        cameraAngle,
        composition,
        negativeSpace: `保持构图中的呼吸空间：${composition}`,
        mobileCrop: raw.id.startsWith('hok-')
          ? '官方横幅完整置入人物区域，窄屏使用 contain；不裁去脸部、伴生物与标志道具。'
          : `竖幅保持完整主体；核心姿态为 ${pose}，脸部和动作道具不得裁切。`,
        shareCardCrop: '单独的文字信息区；人物图保持原比例，不能以扩张或裁切改变轮廓。',
        revealMotion: `${spec.motif} 世界编排；人物图由完整构图淡入，不使用跨人物共享人体蒙版。`,
        forbiddenSimilarityTo: [cid(rawCharacters[(index + 1) % rawCharacters.length].id)],
        status: ready ? 'ART_READY_FOR_REVIEW' : 'DRAFT_ART_SLOT',
      },
      assetRefs: ready ? [aid(raw.id)] : [],
      vectorVersion: `vector.gate7.${spec.key}.v1`,
    };
    return {
      id,
      worldId: spec.worldId,
      testId,
      stableKey: `gate7-${raw.id}`,
      name: raw.name,
      shortTitle: raw.title,
      summary: raw.identity,
      keywords: raw.traits.slice(0, 4),
      freeExplanation: raw.biography,
      portraitAsset: ready ? aid(raw.id) : null,
      shareAsset: ready ? aid(raw.id) : null,
      status: 'active',
      sortOrder: index,
      globalVector: Object.fromEntries(GLOBALS.map(([key], i) => [key, raw.vector[i]])),
      localVector: Object.fromEntries(
        localDimensions.map((d, i) => [d.stableKey, raw.vector[GLOBALS.length + i]]),
      ),
      profile,
      resultTemplate: {
        id: `template.gate7.${spec.key}.${raw.id}`,
        characterId: id,
        locale: 'zh-CN',
        headline: raw.name,
        tagline: raw.title,
        keywords: raw.traits.slice(0, 4),
        whyLines: [
          raw.identity,
          ...raw.events.slice(0, 2).map((e) => `${e.title}：${e.description}`),
        ],
        freeSummary: raw.biography,
        deepReportPreview: `延展阅读预留：${raw.strengths[0]}；${raw.blindSpots[0]}。本轮不创建收费报告或扣费。`,
        shareLine: `${spec.share} · ${raw.name}「${raw.title}」`,
      },
    };
  });
  const assets = rawCharacters
    .filter((c) => assetsById.has(c.id))
    .map((c) => {
      const a = assetsById.get(c.id),
        official = a.mode === 'official-fan-creation-guideline';
      const sourceMetadata = {
        sourceUrl: official ? a.imageSourceUrl : null,
        sourceReference: official ? a.officialUrl : `OpenAI ImageGen ${a.generatedImageId}`,
        sourceOwner: official ? a.sourceOwner : '答案秘境／本轮独立生成图像',
        assetName: `${spec.name} · ${c.name} · 人物独立画面`,
        usageScope: official
          ? a.usageScope
          : '答案秘境本地 Gate 7 人物 Reveal、结果页、图像选项与人工审阅；无生产部署。',
        retrievedAt: official ? a.retrievedAt : createdAt,
        versionOrDate: 'Gate7-20260828-v1',
        notes: official
          ? '来源为本轮可访问官方页面的默认英雄图。用户确认按官方二创方向实施；此记录不代表已取得商业授权，外部商业发布需另行核验。答案秘境不是官方产品或官方合作。'
          : `原图单独保存，等比例 WebP 转码；生成来源 ${a.generatedImageId}，发布文件 SHA256 ${a.sha256}。独立姿态与构图，不套用剪影底板。`,
        assetMode: a.mode,
        reviewStatus: official ? 'source-verified' : 'pending-human-review',
        commercialUseApproved: false,
      };
      return {
        id: aid(c.id),
        stableKey: aid(c.id),
        kind: 'image',
        url: a.assetPath,
        alt: `${c.name}：${c.identity}。${c.title}。`,
        width: a.width,
        height: a.height,
        usage: 'character portrait / reveal / result / accessible image choice',
        sourceMetadata,
        provenance: {
          source: sourceMetadata.sourceReference,
          rights: official
            ? 'Official source; local fan-creation review only; commercial rights unconfirmed'
            : 'Independently generated illustration; human review pending',
          note: 'Asset metadata, source and immutable publication snapshot are preserved.',
        },
      };
    });
  const coverAsset = assetsById.has(spec.hero) ? aid(spec.hero) : null;
  const world = {
    id: spec.worldId,
    slug: spec.key,
    name: spec.name,
    shortDescription: spec.subtitle,
    longDescription: spec.thesis,
    status: 'draft',
    themeKey: spec.themeKey,
    coverAsset,
    heroAsset: coverAsset,
    sortOrder: (worldIndex + 1) * 10,
  };
  const pack = {
    packSchemaVersion: 2,
    ...(spec.predecessor ? { reuseWorldRevision: 1 } : {}),
    packId: `gate7.${spec.key}.content`,
    packRevision: spec.contentRevision ?? 1,
    provenance: {
      source: 'Gate 7 individually authored world and character rebuild',
      createdAt,
      rights:
        'Original editorial scenarios and interpretations; cited classical text references; HOK source rights separately registered.',
      authoringNote:
        'Questions, character biographies, events and visual compositions are independently authored in scripts/gate-7. This builder only resolves typed contracts, transport IDs and hashes; it never synthesizes character identities or scores from gender.',
    },
    assetProvenance: {
      strategy:
        'Independent character artwork and separately registered official HOK source assets',
      references: assets.map((a) => a.id),
    },
    world,
    test: {
      id: testId,
      worldId: spec.worldId,
      slug: `${spec.key}-rebuild`,
      name: spec.nameOfTest,
      subtitle: spec.subtitle,
      description: spec.thesis,
      testType: 'mainline',
      status: 'draft',
      estimatedMinutes: spec.count >= 18 ? 10 : 8,
      coverAsset,
      heroAsset: coverAsset,
      locale: 'zh-CN',
      algorithmVersion: 'answer-mystery-weighted-rms-v1',
      experience,
    },
    globalDimensions,
    localDimensions,
    dimensionWeights,
    questions,
    characters,
    commercial: {
      freeResultEnabled: true,
      deepReportEnabled: false,
      displayPrice: 0,
      currency: 'CNY',
      paywallTitle: '更多解读仍在准备中',
      paywallDescription:
        '本轮完整免费人物结果可读；深度报告、付费、退款与真实支付未在此内容包中启用。',
    },
    assets,
  };
  const complete = { ...pack, contentHash: hash(pack) };
  const filename = `${spec.key}.content-pack.json`;
  await writeFile(new URL(filename, directory), JSON.stringify(complete, null, 2) + '\n');
  manifest.push({
    world: spec.key,
    worldId: spec.worldId,
    testId,
    filename,
    contentHash: complete.contentHash,
    questions: questions.length,
    questionTypeMix,
    characters: characters.length,
    artReady: characters.filter((c) => c.portraitAsset).length,
    genders: characters.reduce(
      (counts, c) => (
        (counts[c.profile.genderPresentation] = (counts[c.profile.genderPresentation] ?? 0) + 1),
        counts
      ),
      {},
    ),
    bytes: Buffer.byteLength(JSON.stringify(complete)),
  });
}
await writeFile(
  new URL('manifest.json', directory),
  JSON.stringify(
    {
      schemaVersion: 1,
      baseline: 'd3a8b660c7e989b79c301930af4303af4d1448a6',
      oldJianghuPreserved: true,
      worlds: manifest,
    },
    null,
    2,
  ) + '\n',
);
console.log(JSON.stringify(manifest, null, 2));
