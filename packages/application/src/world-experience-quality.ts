import {
  ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS,
  type PublicationValidationFinding,
  type TestAuthoringGraph,
} from '@answer-mystery/domain';
import { questionConfigurationIssues } from '@answer-mystery/personality-engine';
import {
  assetSourceMetadataSchema,
  characterProfileSchema,
  questionPresentationSchema,
  worldExperienceSchema,
} from '@answer-mystery/schemas';
import { isSafeAssetUrl } from './asset-url-security';

/** Shared by publication, Studio and offline content review; no world IDs in runtime policy. */
export function validateWorldExperience(graph: TestAuthoringGraph): PublicationValidationFinding[] {
  const findings: PublicationValidationFinding[] = [];
  const add = (
    code: string,
    path: string,
    message: string,
    severity: 'blocker' | 'warning' = 'blocker',
  ) => findings.push({ code, path, message, severity });
  const experience = graph.test.experience;
  if (!experience) {
    if (graph.questions.some((q) => q.type !== 'single-choice'))
      add('WORLD_EXPERIENCE_REQUIRED', 'test.experience', '新题型必须绑定完整的版本化世界规格。');
    return findings;
  }
  const spec = worldExperienceSchema.safeParse(experience);
  if (!spec.success) {
    add('INVALID_EXPERIENCE', 'test.experience', spec.error.message);
    return findings;
  }
  if (experience.worldId !== graph.world.id || experience.questionCount !== graph.questions.length)
    add('EXPERIENCE_OWNERSHIP_OR_COUNT', 'test.experience', '世界归属或实际题量不匹配。');
  const actualMix: Record<string, number> = {};
  const resources = new Set(Object.keys(experience.initialBranchState));
  const dimensions = [
    ...ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS,
    ...graph.localDimensions.map((d) => d.stableKey),
  ];
  if (
    [...graph.localDimensions]
      .map((d) => d.stableKey)
      .sort()
      .join() !== [...experience.localDimensions].sort().join()
  )
    add(
      'LOCAL_DIMENSION_SPEC_MISMATCH',
      'test.experience.localDimensions',
      '局部维度登记与实际模型不一致。',
    );
  for (const [index, question] of graph.questions.entries()) {
    const path = `questions.${question.id}`;
    actualMix[question.type] = (actualMix[question.type] ?? 0) + 1;
    if (!questionPresentationSchema.safeParse(question.presentation).success) {
      add('INVALID_PRESENTATION', path, '每道新题必须具备有效呈现规格。');
      continue;
    }
    const act = experience.acts.find(
      (a) => index + 1 >= a.startQuestion && index + 1 <= a.endQuestion,
    );
    if (question.presentation?.actId !== act?.id)
      add('QUESTION_ACT_MISMATCH', path, '题目不属于当前位置的叙事幕。');
    for (const issue of questionConfigurationIssues(
      { questionId: question.id, type: question.type, presentation: question.presentation },
      question.options.map((o) => o.id),
      resources,
    ))
      add(issue, path, '题型或分支配置存在无效引用。');
    if (question.type === 'image-choice' && question.options.some((o) => !o.asset))
      add('IMAGE_CHOICE_ASSET_REQUIRED', path, '意象选择须有真实图片和可读选项，不能只有空画框。');
  }
  if (
    Object.keys({ ...actualMix, ...experience.questionTypeMix }).some(
      (type) =>
        actualMix[type] !==
        experience.questionTypeMix[type as keyof typeof experience.questionTypeMix],
    )
  )
    add(
      'QUESTION_TYPE_MIX_MISMATCH',
      'test.experience.questionTypeMix',
      '实际题型组合与规格不一致。',
    );
  if (
    resources.size &&
    graph.questions.filter((q) => q.presentation?.branch?.effects.length).length < 4
  )
    add('BRANCH_DECISION_COVERAGE', 'questions', '连续事件至少需要四个影响后续状态的决定。');
  const profiles = graph.characters.flatMap((c) => (c.profile ? [c.profile] : []));
  for (const character of graph.characters) {
    const path = `characters.${character.id}`;
    const parsed = characterProfileSchema.safeParse(character.profile);
    if (!parsed.success) {
      add('INCOMPLETE_CHARACTER_PROFILE', path, parsed.error.message);
      continue;
    }
    const profile = parsed.data;
    if (
      profile.characterId !== character.id ||
      profile.worldId !== character.worldId ||
      profile.displayName !== character.name
    )
      add('PROFILE_IDENTITY_MISMATCH', path, '人物档案必须与同一角色绑定。');
    if (dimensions.some((d) => !profile.traitDimensions[d]?.length))
      add('EVIDENCE_TRAIT_MAPPING_MISSING', path, '每个评分维度必须明确映射该人物的特点。');
    if (profile.visualDirection.status === 'DRAFT_ART_SLOT')
      add(
        'DRAFT_ART_SLOT',
        path,
        `${character.name} 的独立画面尚待制作，不能标记视觉验收通过。`,
        'warning',
      );
    if (profile.visualDirection.status === 'ART_READY_FOR_REVIEW' && !character.portraitAsset)
      add('MISSING_READY_PORTRAIT', path, '待审画面必须绑定可访问素材。');
    for (const id of profile.assetRefs)
      if (!graph.assets?.some((a) => a.id === id))
        add('PROFILE_ASSET_REFERENCE_MISSING', path, `素材 ${id} 未登记。`);
  }
  if (experience.genderPreferenceMode === 'enabled')
    for (const preference of ['preferMale', 'preferFemale'] as const) {
      const count = profiles.filter((c) =>
        c.genderPreferenceEligibility.includes(preference),
      ).length;
      if (count < experience.minPreferredGenderCandidates)
        add(
          'PREFERRED_CANDIDATE_COVERAGE',
          'characters',
          `${preference} 只有 ${count} 个明确候选，低于登记的最低数量。`,
        );
    }
  const assetIds = new Set(
    graph.characters
      .flatMap((c) => [c.portraitAsset, c.shareAsset, ...(c.profile?.assetRefs ?? [])])
      .filter(Boolean),
  );
  for (const asset of graph.assets ?? [])
    if (assetIds.has(asset.id)) {
      if (!assetSourceMetadataSchema.safeParse(asset.sourceMetadata).success)
        add(
          'ASSET_SOURCE_METADATA_REQUIRED',
          `assets.${asset.id}`,
          '人物素材需登记来源、用途、版本与审查状态。',
        );
      if (
        !isSafeAssetUrl(asset.url) ||
        (asset.sourceMetadata?.sourceUrl && !isSafeAssetUrl(asset.sourceMetadata.sourceUrl))
      )
        add('UNSAFE_ASSET_SOURCE', `assets.${asset.id}`, '素材与来源 URL 必须安全且不携带凭据。');
    }
  return [...findings, ...detectQuestionTemplates([graph])];
}

export function detectQuestionTemplates(
  graphs: readonly TestAuthoringGraph[],
): PublicationValidationFinding[] {
  const findings: PublicationValidationFinding[] = [];
  const warn = (code: string, path: string, message: string) =>
    findings.push({ code, path, message, severity: 'warning' });
  const nouns = graphs
    .flatMap((g) => [g.world.name, ...g.characters.map((c) => c.name)])
    .sort((a, b) => b.length - a.length);
  const normalize = (text: string) =>
    nouns
      .reduce((s, n) => s.replaceAll(n, '人物或世界'), text)
      .replace(/[\s，。！？、：；“”「」]/g, '');
  const prompts = new Map<string, string>();
  const promptList: { id: string; text: string; worldId: string }[] = [];
  const grams = (value: string) =>
    new Set(Array.from({ length: Math.max(0, value.length - 1) }, (_, i) => value.slice(i, i + 2)));
  const similarity = (left: string, right: string) => {
    const a = grams(left),
      b = grams(right),
      common = [...a].filter((value) => b.has(value)).length;
    return common / Math.max(1, a.size + b.size - common);
  };
  const art = new Map<string, string>();
  for (const graph of graphs) {
    const openings = new Map<string, string[]>();
    const structures = new Map<string, number>();
    let genericStemCount = 0;
    for (const q of graph.questions) {
      const normalized = normalize(q.prompt);
      const previous = prompts.get(normalized);
      if (previous)
        warn('DUPLICATE_PROMPT_TEMPLATE', q.id, `与 ${previous} 去除专名后的题面相同。`);
      prompts.set(normalized, q.id);
      for (const previous of promptList)
        if (previous.text !== normalized && similarity(previous.text, normalized) >= 0.7)
          warn(
            'NEAR_DUPLICATE_PROMPT',
            q.id,
            `与 ${previous.id} 的去专名二元词组相似度超过 70%；请审阅是否只替换场景词。`,
          );
      promptList.push({ id: q.id, text: normalized, worldId: graph.world.id });
      if (/你会(怎么|怎样|如何)做|面对.{0,8}你(会|更)|选择你最/.test(q.prompt)) genericStemCount++;
      for (const other of graphs)
        if (other.world.id !== graph.world.id && q.prompt.includes(other.world.name))
          warn(
            'CROSS_WORLD_VOCABULARY',
            q.id,
            `题面直接使用另一世界名称 ${other.world.name}，请核实内容归属。`,
          );
      const opening = normalized.slice(0, 8);
      openings.set(opening, [...(openings.get(opening) ?? []), q.id]);
      const structure = q.presentation?.decisionStructure ?? q.type;
      structures.set(structure, (structures.get(structure) ?? 0) + 1);
      if (q.options.some((o) => /选项[ABCD]|答案[1234]|方案[一二三四]$/.test(o.label)))
        warn('GENERIC_OPTION_COPY', q.id, '存在缺乏情境动作的选项标签。');
      const weights = q.options.map((o) => graph.optionWeights.filter((w) => w.optionId === o.id));
      const dims = [...new Set(weights.flatMap((ws) => ws.map((w) => w.dimensionId)))];
      let widest = 0;
      for (const d of dims) {
        const values = weights.map((ws) => ws.find((w) => w.dimensionId === d)?.weight ?? 0);
        widest = Math.max(widest, Math.max(...values) - Math.min(...values));
      }
      if (widest === 0)
        warn('ZERO_QUESTION_CONTRIBUTION', q.id, '全部选项的维度信号相同，不能区分本次选择。');
      else if (widest < 3)
        warn('LOW_QUESTION_CONTRIBUTION', q.id, '选项最大维度跨度低于 3，容易被其他题目淹没。');
      for (let a = 0; a < q.options.length; a++)
        for (let b = a + 1; b < q.options.length; b++) {
          const distance = Math.sqrt(
            dims.reduce(
              (sum, d) =>
                sum +
                ((weights[a].find((w) => w.dimensionId === d)?.weight ?? 0) -
                  (weights[b].find((w) => w.dimensionId === d)?.weight ?? 0)) **
                  2,
              0,
            ) / Math.max(1, dims.length),
          );
          if (distance < 2)
            warn(
              'NEAR_IDENTICAL_OPTION_VECTORS',
              q.id,
              `${q.options[a].label} / ${q.options[b].label} 的向量 RMS 距离仅 ${distance.toFixed(2)}。`,
            );
        }
      const polarized = q.options.map((o) =>
        /无私|卑鄙|邪恶|残忍|自私|正确答案|当然应该/.test(o.label),
      );
      if (polarized.some(Boolean))
        warn(
          'MORALIZED_OPTION_COPY',
          q.id,
          '存在预先褒贬的选项措辞；请检查是否把倾向选择写成明显的好坏题。',
        );
    }
    if (genericStemCount / Math.max(1, graph.questions.length) > 0.4)
      warn(
        'FIXED_STEM_RATIO',
        graph.test.id,
        `通用问句占 ${genericStemCount}/${graph.questions.length}，请检查情境是否真正进入决策。`,
      );
    if (graph.test.experience && new Set(graph.questions.map((q) => q.type)).size < 3)
      warn('LOW_QUESTION_TYPE_DIVERSITY', graph.test.id, '世界规格仅使用不到三种题型。');
    for (const d of [...graph.globalDimensions, ...graph.localDimensions]) {
      const covered = graph.questions.filter(
        (q) =>
          new Set(
            q.options.map(
              (o) =>
                graph.optionWeights.find((w) => w.optionId === o.id && w.dimensionId === d.id)
                  ?.weight ?? 0,
            ),
          ).size > 1,
      ).length;
      if (covered < 2)
        warn('LOW_DIMENSION_COVERAGE', d.id, `${d.label} 只有 ${covered} 道具有区分度的题目。`);
    }
    for (const [opening, ids] of openings)
      if (ids.length > 2)
        warn(
          'REPEATED_QUESTION_OPENING',
          graph.test.id,
          `开头「${opening}」重复 ${ids.length} 次：${ids.join(', ')}`,
        );
    for (const [structure, count] of structures)
      if (count / graph.questions.length > 0.6)
        warn(
          'REPEATED_DECISION_STRUCTURE',
          graph.test.id,
          `${structure} 占 ${count}/${graph.questions.length}；请人工检查是否只是换皮。`,
        );
    for (const c of graph.characters)
      if (c.profile) {
        const direction = c.profile.visualDirection;
        const fingerprint = normalize(
          [direction.pose, direction.silhouette, direction.composition, direction.cameraAngle].join(
            '|',
          ),
        );
        const previous = art.get(fingerprint);
        if (previous)
          warn(
            'DUPLICATE_ART_DIRECTION',
            c.id,
            `与 ${previous} 的姿态、轮廓、构图和镜头完全相同。`,
          );
        art.set(fingerprint, c.id);
      }
  }
  if (graphs.length > 1 && graphs.every((g) => g.questions.length === 12))
    warn('ALL_WORLDS_FIXED_12', 'worlds', '所有世界仍为 12 题。');
  return findings;
}
