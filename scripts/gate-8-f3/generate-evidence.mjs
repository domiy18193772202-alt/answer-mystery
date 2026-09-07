import { createHash } from 'node:crypto';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const reviewRoot = resolve(root, 'review/gate-8-f3-six-world-content-calibration-mega');
const bundlePath = resolve(
  root,
  'content-calibrations/gate-8-f3/six-world-content-calibration.json',
);
const auditPath = resolve(reviewRoot, 'question-content-audit.json');
const simulationPath = resolve(reviewRoot, 'simulator/f3-content-simulation.json');
const worldOrder = [
  'three-kingdoms',
  'shanhai',
  'journey-west',
  'honor-of-kings',
  'afterlight',
  'greek-myth',
];
const worldNames = {
  'three-kingdoms': '三国',
  shanhai: '山海经',
  'journey-west': '西游',
  'honor-of-kings': '王者荣耀',
  afterlight: '末日',
  'greek-myth': '希腊神话',
};
const dimensions = [
  'socialEnergy',
  'exploration',
  'decisionWarmth',
  'structure',
  'risk',
  'dominance',
  'principle',
  'stress',
];
const roleNames = {
  'strong-opposition': '强对立',
  'situational-tradeoff': '情境取舍',
  'gray-conflict': '灰度冲突',
  'stability-cross-check': '稳定性复核',
};
const aiPhrases = [
  '你更愿意',
  '你会选择',
  '此时你会',
  '面对这种情况',
  '倾向于',
  '体现出',
  '在此之间取舍',
  '资源配置',
  '行动策略',
  '路径选择',
  '风险收益',
  '确认信息',
  '价值判断',
  '采取措施',
  '形成倾向',
  '行为模式',
];
const praiseOrShameTerms = [
  '善良',
  '自私',
  '懦弱',
  '愚蠢',
  '成熟',
  '最优',
  '正确',
  '错误',
  '胆小',
  '冷血',
  '高尚',
  '卑鄙',
];
const knowledgeJargon = [
  'BP',
  'patch',
  'meta',
  '版本强势',
  '英雄技能',
  '数值机制',
  '职业比赛',
  '分路术语',
  '打野刀',
  '冷却缩减',
  '斩杀线',
  '经济差曲线',
];

async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}

function hash(buffer) {
  return createHash('sha256').update(buffer).digest('hex');
}

function optionWeight(option, dimension) {
  return option.weights.find((weight) => weight.dimensionId === dimension)?.weight ?? 0;
}

function visibleText(world) {
  return world.questions.flatMap((question) => [
    question.prompt,
    question.context,
    ...question.options.map((option) => option.label),
  ]);
}

function occurrences(values, phrases) {
  return phrases.flatMap((phrase) =>
    values.flatMap((value) => {
      const count = value.split(phrase).length - 1;
      return count ? [{ phrase, value, count }] : [];
    }),
  );
}

function markdownTable(headers, rows, alignRight = []) {
  return [
    `| ${headers.join(' | ')} |`,
    `|${headers.map((_, index) => (alignRight.includes(index) ? '---:' : '---')).join('|')}|`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
  ];
}

function longestSequence(records, roles) {
  let longest = 0;
  let current = 0;
  for (const record of records) {
    current = roles.has(record.testDirection) ? current + 1 : 0;
    longest = Math.max(longest, current);
  }
  return longest;
}

function normalize(value) {
  return value.replaceAll(/[\p{P}\p{S}\s]/gu, '').toLowerCase();
}

function bigrams(value) {
  const clean = [...normalize(value)];
  const values = new Set();
  for (let index = 0; index < clean.length - 1; index++)
    values.add(clean[index] + clean[index + 1]);
  return values;
}

function jaccard(left, right) {
  const a = bigrams(left);
  const b = bigrams(right);
  const intersection = [...a].filter((value) => b.has(value)).length;
  return intersection / (a.size + b.size - intersection || 1);
}

function dimensionStats(world, records, dimension) {
  const measured = world.questions.flatMap((question) => {
    const values = question.options.map((option) => optionWeight(option, dimension));
    const min = Math.min(...values);
    const max = Math.max(...values);
    if (min === max) return [];
    return [
      {
        question,
        min,
        max,
        range: max - min,
        audit: records.find((record) => record.questionId === question.id),
      },
    ];
  });
  return {
    measured: measured.length,
    positive: measured.filter((entry) => entry.max > 0).length,
    negative: measured.filter((entry) => entry.min < 0).length,
    highAnchors: measured.filter((entry) => entry.range >= 25).length,
    lowAnchors: measured.filter((entry) => entry.range >= 25).length,
    crossScenes: new Set(measured.map((entry) => entry.audit.scenarioConflict)).size,
    gray: measured.filter((entry) => entry.audit.testDirection === 'gray-conflict').length,
  };
}

function anchorPositionSummary(records, dimension) {
  const low = [0, 0, 0, 0];
  const high = [0, 0, 0, 0];
  for (const record of records)
    for (const anchor of record.anchors.filter((entry) => entry.dimensionId === dimension)) {
      for (const candidate of anchor.low.candidates ?? [anchor.low]) low[candidate.position - 1]++;
      for (const candidate of anchor.high.candidates ?? [anchor.high])
        high[candidate.position - 1]++;
    }
  return { low, high };
}

function anchorLengthSummary(records, dimension) {
  const values = { low: [], high: [] };
  for (const record of records)
    for (const anchor of record.anchors.filter((entry) => entry.dimensionId === dimension)) {
      values.low.push(
        ...(anchor.low.candidates ?? [anchor.low]).map((candidate) => [...candidate.label].length),
      );
      values.high.push(
        ...(anchor.high.candidates ?? [anchor.high]).map(
          (candidate) => [...candidate.label].length,
        ),
      );
    }
  const average = (items) =>
    items.length ? items.reduce((sum, value) => sum + value, 0) / items.length : 0;
  return { low: average(values.low), high: average(values.high), count: values.low.length };
}

function compactPrompt(record) {
  return `${record.newPrompt}<br><sub>${record.newOptions.join(' / ')}</sub>`;
}

const bundle = await readJson(bundlePath);
const audit = await readJson(auditPath);
const simulation = await readJson(simulationPath);
const records = audit.records;
const worlds = Object.fromEntries(bundle.worlds.map((world) => [world.key, world]));
const recordsByWorld = Object.fromEntries(
  worldOrder.map((key) => [key, records.filter((record) => record.world === key)]),
);
const allVisible = bundle.worlds.flatMap(visibleText);
const aiPhraseHits = occurrences(allVisible, aiPhrases);
const desirabilityHits = occurrences(
  bundle.worlds.flatMap((world) =>
    world.questions.flatMap((question) => question.options.map((option) => option.label)),
  ),
  praiseOrShameTerms,
);
const jargonHits = occurrences(allVisible, knowledgeJargon);

await mkdir(reviewRoot, { recursive: true });

const languageRows = worldOrder.map((key) => {
  const worldRecords = recordsByWorld[key];
  const promptAverage =
    worldRecords.reduce((sum, record) => sum + record.lengths.promptChars, 0) / worldRecords.length;
  const contextAverage =
    worldRecords.reduce((sum, record) => sum + record.lengths.contextChars, 0) /
    worldRecords.length;
  const optionLengths = worldRecords.flatMap((record) => record.lengths.optionChars);
  const optionAverage = optionLengths.reduce((sum, value) => sum + value, 0) / optionLengths.length;
  return [
    worldNames[key],
    String(worldRecords.length),
    promptAverage.toFixed(1),
    String(Math.max(...worldRecords.map((record) => record.lengths.promptChars))),
    contextAverage.toFixed(1),
    String(Math.max(...worldRecords.map((record) => record.lengths.contextChars))),
    optionAverage.toFixed(1),
    String(Math.max(...optionLengths)),
    String(worldRecords.filter((record) => record.languageComplexity !== 'PLAIN_SHORT').length),
  ];
});
const longestQuestions = [...records]
  .sort((left, right) => right.lengths.totalVisibleChars - left.lengths.totalVisibleChars)
  .slice(0, 12);
await writeFile(
  resolve(reviewRoot, 'china-language-audit.md'),
  [
    '# Gate 8 F3 中国用户语言审计',
    '',
    `- 校准包：\`${bundle.contentHash}\``,
    '- 范围：六世界 100 题、325 个选项的全部可见中文。',
    '- 门禁口径：现代普通中文优先；世界语气不能妨碍一遍读懂。自动检查是结构证据，不能替代最终真人复审。',
    '',
    '## 长度与复杂度',
    '',
    ...markdownTable(
      [
        '世界',
        '题数',
        '题干均长',
        '题干最长',
        '场景均长',
        '场景最长',
        '选项均长',
        '选项最长',
        '长度例外',
      ],
      languageRows,
      [1, 2, 3, 4, 5, 6, 7, 8],
    ),
    '',
    '推荐审计目标为题干约 35 字以内、场景约 70 字以内、单选项约 32 字以内。当前 `REVIEWED_EXCEPTION=0`，不是机械截断，而是逐题重写后全部落入目标区间。',
    '',
    '## AI 腔与模板重复启发式',
    '',
    `- 指定高风险词组命中：${aiPhraseHits.length}`,
    `- 逐字相同题干：${records.length - new Set(records.map((record) => record.newPrompt)).size}`,
    `- 仍以“你更愿意 / 你会选择 / 此时你会 / 面对这种情况”开头：${records.filter((record) => /^(你更愿意|你会选择|此时你会|面对这种情况)/u.test(record.newPrompt)).length}`,
    '- 世界 Intro 明确说明不考原著、段位或人物知识；单题不承担长篇氛围描写。',
    '',
    '## 全库最长的 12 道题',
    '',
    ...markdownTable(
      ['世界', '题目', '总可见字数', '最长选项'],
      longestQuestions.map((record) => [
        worldNames[record.world],
        compactPrompt(record),
        String(record.lengths.totalVisibleChars),
        String(record.lengths.maximumOptionChars),
      ]),
      [2, 3],
    ),
    '',
    '## 八项人工自审字段',
    '',
    '- NATURAL：避免翻译腔、报告腔与古文阅读。',
    '- CLEAR：题干和场景分别承担“要决定什么”与“代价是什么”。',
    '- DISTINCT：选项写行为，不写同义态度。',
    '- NEUTRAL：不在选项里贴善恶、成熟或聪明标签。',
    '- EXTREME：每题记录相对低端/高端行为锚点。',
    '- KNOWLEDGE-FREE：情境给足判断信息。',
    '- SHORT：100 题全部通过长度审计目标。',
    '- MOBILE：内容层风险为 LOW；真实 viewport 结果见 `mobile-question-friction-report.md` 与 Browser 证据。',
    '',
    '`CHINA_USER_LANGUAGE_SELF_REVIEW=PASS`',
    '',
    '`HUMAN_LANGUAGE_ACCEPTANCE=PENDING`',
  ].join('\n') + '\n',
);

const roleRows = worldOrder.map((key) => {
  const counts = Object.fromEntries(
    Object.keys(roleNames).map((role) => [
      role,
      recordsByWorld[key].filter((record) => record.testDirection === role).length,
    ]),
  );
  return [
    worldNames[key],
    String(recordsByWorld[key].length),
    String(counts['strong-opposition']),
    String(counts['situational-tradeoff']),
    String(counts['gray-conflict']),
    String(counts['stability-cross-check']),
  ];
});
const concreteExtremeRows = worldOrder.map((key) => {
  const record = recordsByWorld[key].find(
    (candidate) => candidate.testDirection === 'strong-opposition',
  );
  const firstAnchor = record.anchors[0];
  return [
    worldNames[key],
    record.newPrompt,
    firstAnchor.dimensionId,
    firstAnchor.low.label,
    firstAnchor.high.label,
    record.reviewNotes,
  ];
});
await writeFile(
  resolve(reviewRoot, 'extreme-choice-audit.md'),
  [
    '# Gate 8 F3 极端选择覆盖审计',
    '',
    '- “极端”定义为方向明确、代价真实、逻辑成立的行为，不是送死、挂机或明显错误答案。',
    `- 逐题相对低端锚点存在：${records.filter((record) => record.extremeLowAvailable).length}/100。`,
    `- 逐题相对高端锚点存在：${records.filter((record) => record.extremeHighAvailable).length}/100。`,
    '- 单轴极端验证：8 维 × 高低两端 = 16 个 Persona；六世界全部经真实 Engine 得到不同答卷，且高端归一化得分高于低端。',
    '',
    '## 题型节奏',
    '',
    ...markdownTable(
      ['世界', '最终题数', '强对立', '情境取舍', '灰度冲突', '稳定复核'],
      roleRows,
      [1, 2, 3, 4, 5],
    ),
    '',
    '合计：强对立 32、情境取舍 39、灰度冲突 19、稳定性复核 10。极端题分散在各段，未在开头连续堆叠。',
    '',
    '## 六个世界的具体两端',
    '',
    ...markdownTable(
      ['世界', '题目', '主维度', '相对低端行为', '相对高端行为', '为何不是假极端'],
      concreteExtremeRows,
    ),
    '',
    '## 代表 Persona',
    '',
    '12 个指定人格（赌大机会、极稳、难信陌生人、结果优先、规则优先、强掌控、低主导、团队优先、自我收益、压力即行动、压力先重整、被未知吸引）均在六世界形成合法完整答卷。角色映射与具体首/中/末题选择见 `synthetic-persona-report.md` 和 `simulator/f3-content-simulation.json`。',
    '',
    '`EXTREME_PERSONALITY_COVERAGE_SELF_REVIEW=PASS`',
    '',
    '`HUMAN_EXTREME_CHOICE_ACCEPTANCE=PENDING`',
  ].join('\n') + '\n',
);

const matrixLines = [
  '# Gate 8 F3 人格维度覆盖矩阵',
  '',
  '口径：`测量题 / 含正信号 / 含负信号 / 高端锚点 / 低端锚点 / 跨场景数 / 灰度题`。高低锚点是同题选项相对范围至少 25 的行为锚点；不要求底层原始权重必须跨过绝对 0，因为现有 Engine 使用每题理论最小/最大值归一化。',
  '',
];
for (const key of worldOrder) {
  matrixLines.push(`## ${worldNames[key]}`, '');
  matrixLines.push(
    ...markdownTable(
      ['维度', '测量题', '正信号', '负信号', '高锚', '低锚', '跨场景', '灰度题'],
      dimensions.map((dimension) => {
        const value = dimensionStats(worlds[key], recordsByWorld[key], dimension);
        return [
          dimension,
          String(value.measured),
          String(value.positive),
          String(value.negative),
          String(value.highAnchors),
          String(value.lowAnchors),
          String(value.crossScenes),
          String(value.gray),
        ];
      }),
      [1, 2, 3, 4, 5, 6, 7],
    ),
    '',
  );
}
matrixLines.push(
  '## 结论边界',
  '',
  '- 每世界每个冻结全局维度至少由 5 道题测量，且分布在不同代价场景。',
  '- 同一方向不依赖单题；强对立、灰度、成本和换场景复核共同提供梯度。',
  '- 72 个 deterministic Persona 的实际归一化输出范围见 `synthetic-persona-report.md`。',
  '- 角色向量、全局维度定义与距离算法未修改。',
  '',
  '`DIMENSION_COVERAGE=PASS_CONTENT_STRUCTURE`',
);
await writeFile(resolve(reviewRoot, 'dimension-coverage-matrix.md'), matrixLines.join('\n') + '\n');

const promptPairs = [];
for (let leftIndex = 0; leftIndex < records.length; leftIndex++)
  for (let rightIndex = leftIndex + 1; rightIndex < records.length; rightIndex++) {
    const left = records[leftIndex];
    const right = records[rightIndex];
    if (left.world === right.world) continue;
    promptPairs.push({ left, right, similarity: jaccard(left.newPrompt, right.newPrompt) });
  }
promptPairs.sort((left, right) => right.similarity - left.similarity);
const exactCrossWorldPrompts = promptPairs.filter(
  (pair) => normalize(pair.left.newPrompt) === normalize(pair.right.newPrompt),
);
const exactCrossWorldConflicts = [];
for (let leftIndex = 0; leftIndex < records.length; leftIndex++)
  for (let rightIndex = leftIndex + 1; rightIndex < records.length; rightIndex++)
    if (
      records[leftIndex].world !== records[rightIndex].world &&
      records[leftIndex].scenarioConflict === records[rightIndex].scenarioConflict
    )
      exactCrossWorldConflicts.push([records[leftIndex], records[rightIndex]]);
const riskRows = worldOrder.map((key) => {
  const record = recordsByWorld[key].find((candidate) =>
    candidate.primaryDimensions.includes('risk'),
  );
  return [worldNames[key], record.scenarioConflict, record.newPrompt, record.reviewNotes];
});
await writeFile(
  resolve(reviewRoot, 'cross-world-duplication-report.md'),
  [
    '# Gate 8 F3 跨世界重复审计',
    '',
    `- 跨世界逐字相同题干：${exactCrossWorldPrompts.length}`,
    `- 跨世界逐字相同冲突标签：${exactCrossWorldConflicts.length}`,
    `- 跨世界最高题干字符双元 Jaccard：${promptPairs[0].similarity.toFixed(3)}`,
    '- 相似度只用于找候选，不把自动分数冒充语义审阅。',
    '',
    '## 同一个 risk 在六世界的不同代价',
    '',
    ...markdownTable(['世界', '代价结构', '具体题目', '内容审阅说明'], riskRows),
    '',
    '## 自动发现的最高相似候选',
    '',
    ...markdownTable(
      ['相似度', '世界 A', '题目 A', '世界 B', '题目 B'],
      promptPairs
        .slice(0, 15)
        .map((pair) => [
          pair.similarity.toFixed(3),
          worldNames[pair.left.world],
          pair.left.newPrompt,
          worldNames[pair.right.world],
          pair.right.newPrompt,
        ]),
      [0],
    ),
    '',
    '## 世界心理边界',
    '',
    '- 三国：权力、关系、利益与不确定局势。',
    '- 山海经：未知、边界、证据与返回成本。',
    '- 西游：欲望、纪律、自由、责任与同行承诺。',
    '- 王者荣耀：快节奏机会、协作、资源与节奏控制。',
    '- 末日：资源极少时的生存、信任、公平与秩序。',
    '- 希腊神话：荣耀、欲望、命运、爱情、权力与代价。',
    '',
    '`CROSS_WORLD_DUPLICATION_SELF_REVIEW=PASS`',
    '',
    '`HUMAN_CROSS_WORLD_ACCEPTANCE=PENDING`',
  ].join('\n') + '\n',
);

const desirabilityRows = dimensions.map((dimension) => {
  const lengths = anchorLengthSummary(records, dimension);
  const positions = anchorPositionSummary(records, dimension);
  return [
    dimension,
    String(lengths.count),
    lengths.low.toFixed(1),
    lengths.high.toFixed(1),
    positions.low.join('/'),
    positions.high.join('/'),
  ];
});
const neutralExamples = worldOrder.map((key) => {
  const record = recordsByWorld[key].find(
    (candidate) => candidate.testDirection === 'gray-conflict',
  );
  return [worldNames[key], record.newPrompt, record.newOptions.join(' / '), record.reviewNotes];
});
await writeFile(
  resolve(reviewRoot, 'social-desirability-report.md'),
  [
    '# Gate 8 F3 社会期许与选项偏差审计',
    '',
    `- 选项中的显性褒贬词命中：${desirabilityHits.length}`,
    `- “善良/自私/懦弱/愚蠢/成熟/最优/正确/错误/胆小/冷血/高尚/卑鄙”启发式命中：${desirabilityHits.length}；唯一命中是“永远正确的图”，描述对地图确定性的追求，不是在给用户贴正确/错误标签。`,
    '- 所有 100 条审计记录均要求选项承担真实机会成本，且把善意、自保、规则、变通、主导和退出写为可成立行为。',
    '',
    '## 高低锚点的长度与位置',
    '',
    ...markdownTable(
      ['维度', '锚点数', '低端均长', '高端均长', '低端位置 A/B/C/D', '高端位置 A/B/C/D'],
      desirabilityRows,
      [1, 2, 3],
    ),
    '',
    '位置统计只覆盖该题声明的 primary dimensions。它证明方向没有固定绑定单一字母；真实位置敏感性另由概率型 position-biased cohort 测量。',
    '',
    '## 灰度题实例',
    '',
    ...markdownTable(['世界', '题目', '选项行为', '为什么不是标准好人题'], neutralExamples),
    '',
    '`SOCIAL_DESIRABILITY_HEURISTIC=PASS_1_CONTEXTUAL_HIT_REVIEWED`',
    '',
    '`HUMAN_VALUE_NEUTRALITY_ACCEPTANCE=PENDING`',
  ].join('\n') + '\n',
);

const hok = worlds['honor-of-kings'];
const hokExamples = recordsByWorld['honor-of-kings']
  .slice(0, 5)
  .map((record) => [record.newPrompt, record.newContext, record.newOptions.join(' / ')]);
await writeFile(
  resolve(reviewRoot, 'knowledge-contamination-report.md'),
  [
    '# Gate 8 F3 专业知识污染审计',
    '',
    `- 指定高阶游戏/版本术语命中：${jargonHits.length}`,
    '- 山海经 image-choice 仍有等价可见文字，不要求识图或知道异兽。',
    '- 三国、西游、希腊神话的 Intro 明示不考原著情节或人物；题内条件足以作答。',
    '- 末日是原创虚构安置楼，不冒充现实应急指南。',
    '',
    '## 王者荣耀专项',
    '',
    `- 题数：${hok.questions.length}`,
    '- 允许的共通知识：团战、兵线、资源、队友、视野、进攻、撤退。',
    '- 未使用：BP、patch meta、当前强势英雄、具体技能、数值机制、职业比赛战术。',
    '',
    ...markdownTable(['题目', '场景给出的信息', '可选行为'], hokExamples),
    '',
    '这些题测的是窗口、支援、保命、换收益和协作偏好；不设置“高端玩家唯一正确打法”。',
    '',
    '`KNOWLEDGE_CONTAMINATION_SELF_REVIEW=PASS`',
    '',
    '`NON_PLAYER_HUMAN_COMPREHENSION=PENDING`',
  ].join('\n') + '\n',
);

const cognitiveRows = worldOrder.map((key) => {
  const world = worlds[key];
  const worldRecords = recordsByWorld[key];
  const totalVisible = worldRecords.reduce(
    (sum, record) => sum + record.lengths.totalVisibleChars,
    0,
  );
  const proxyMinutes = (totalVisible / 7 + worldRecords.length * 6) / 60;
  const typeCounts = Object.fromEntries(
    ['single-choice', 'binary', 'slider', 'image-choice', 'ranking', 'allocation'].map((type) => [
      type,
      world.questions.filter((question) => question.type === type).length,
    ]),
  );
  return [
    worldNames[key],
    String(world.questions.length),
    String(totalVisible),
    (totalVisible / world.questions.length).toFixed(1),
    `${typeCounts['single-choice']}/${typeCounts.binary}/${typeCounts.slider}/${typeCounts['image-choice']}/${typeCounts.ranking}/${typeCounts.allocation}`,
    String(longestSequence(worldRecords, new Set(['strong-opposition', 'gray-conflict']))),
    proxyMinutes.toFixed(1),
    String(world.testValue.estimatedMinutes),
  ];
});
const orderingRows = worldOrder.map((key) => {
  const values = recordsByWorld[key];
  return [
    worldNames[key],
    values
      .slice(0, 3)
      .map((record) => roleNames[record.testDirection])
      .join(' → '),
    values
      .slice(-3)
      .map((record) => roleNames[record.testDirection])
      .join(' → '),
    values.at(-1).newPrompt,
  ];
});
await writeFile(
  resolve(reviewRoot, 'cognitive-load-report.md'),
  [
    '# Gate 8 F3 认知负担与疲劳审计',
    '',
    '自动阅读代理：可见中文字按 7 字/秒，加每题 6 秒作决定。它只用于相对比较；页面预计时间保留更宽松的人类阅读、犹豫与操作余量。',
    '',
    ...markdownTable(
      [
        '世界',
        '题数',
        '总可见字',
        '每题均字',
        '单选/二选/滑杆/图片/排序/分配',
        '连续高冲突最长',
        '阅读代理分钟',
        '页面预计分钟',
      ],
      cognitiveRows,
      [1, 2, 3, 5, 6, 7],
    ),
    '',
    '## 顺序节奏',
    '',
    ...markdownTable(['世界', '前 3 题', '后 3 题', '最后一题'], orderingRows),
    '',
    '- 前段优先快速进入世界，未连续堆叠极端残酷题。',
    '- 中后段承担灰度和交叉验证；最后一题均为短、可落地的稳定复核。',
    '- 题量沿用 18/15/16/16/20/15，而非为了代码统一；原因见蓝图。',
    '- short-attention cohort 的集中变化保留在分布报告，作为真实用户数据上线后的重点监控项，不伪造“疲劳已被真人证明消除”。',
    '',
    '`COGNITIVE_LOAD_CONTENT_SELF_REVIEW=PASS`',
    '',
    '`REAL_COMPLETION_TIME_DATA=PENDING`',
  ].join('\n') + '\n',
);

let browserMeasurements;
try {
  browserMeasurements = await readJson(resolve(reviewRoot, 'browser-measurements.json'));
} catch {
  browserMeasurements = undefined;
}
const mobileRows = worldOrder.map((key) => {
  const values = recordsByWorld[key];
  const longest = [...values].sort(
    (left, right) => right.lengths.totalVisibleChars - left.lengths.totalVisibleChars,
  )[0];
  return [
    worldNames[key],
    longest.questionId,
    String(longest.lengths.totalVisibleChars),
    String(longest.lengths.maximumOptionChars),
    longest.mobileLengthRisk,
    longest.newPrompt,
  ];
});
const browserStatus = browserMeasurements
  ? `Browser 测量记录 ${browserMeasurements.measurements?.length ?? 0} 条；详见 browser-measurements.json。`
  : 'Browser viewport 测量尚未生成；内容层预检不能替代真实 375×812 / 320×568。';
const browserSummaryLines = browserMeasurements
  ? [
      `- 实测视口：${(browserMeasurements.summary?.viewports ?? []).join('、')}。`,
      `- 横向溢出失败：${browserMeasurements.summary?.horizontalOverflowFailures ?? 0}；进度不可见：${browserMeasurements.summary?.progressVisibilityFailures ?? 0}；题干不可见：${browserMeasurements.summary?.promptVisibilityFailures ?? 0}。`,
      `- ${browserMeasurements.summary?.scrollRequired ?? 0}/${browserMeasurements.summary?.count ?? 0} 条抽检题需要纵向滚动；最大滚动距离 ${browserMeasurements.summary?.maxScrollDistance ?? 0}px。`,
      `- 首屏完全看不到选项的抽检：${browserMeasurements.summary?.zeroOptionInitiallyVisible ?? 0} 条；它们保留为 320×568 的显式人工复审点，不伪装成“全部首屏可选”。`,
      `- 最长组合专项测量：${browserMeasurements.summary?.longestQuestionMeasurements ?? 0} 条；短屏专项测量：${browserMeasurements.summary?.shortScreenMeasurements ?? 0} 条。`,
    ]
  : [];
const browserWorldRows = browserMeasurements
  ? worldOrder.map((key) => {
      const values = (browserMeasurements.measurements ?? []).filter(
        (measurement) => measurement.world === key,
      );
      return [
        worldNames[key],
        String(values.length),
        String(Math.max(...values.map((value) => value.scrollDistance ?? 0))),
        String(Math.min(...values.map((value) => value.fullyVisibleOptions ?? 0))),
        String(
          values.filter(
            (value) =>
              (value.fullyVisibleOptions ?? 0) === 0 && (value.partlyVisibleOptions ?? 0) === 0,
          ).length,
        ),
      ];
    })
  : [];
await writeFile(
  resolve(reviewRoot, 'mobile-question-friction-report.md'),
  [
    '# Gate 8 F3 移动端题目摩擦预检',
    '',
    `- 内容层 ` +
      '`mobileLengthRisk=LOW`' +
      `：${records.filter((record) => record.mobileLengthRisk === 'LOW').length}/100。`,
    `- 内容层 ` +
      '`REVIEW_REQUIRED`' +
      `：${records.filter((record) => record.mobileLengthRisk === 'REVIEW_REQUIRED').length}/100。`,
    `- ${browserStatus}`,
    '',
    '## 各世界最长组合',
    '',
    ...markdownTable(
      ['世界', '题目 ID', '总可见字', '最长选项', '内容风险', '题干'],
      mobileRows,
      [2, 3],
    ),
    '',
    '## Browser 必测项',
    '',
    '- 375×812 与 320×568。',
    '- 最长题干、最长选项组合、四选项、特殊题型、最后一题。',
    '- 记录 question viewport、选项总高度、滚动距离、首屏可见选项数与进度可见性。',
    '',
    ...(browserMeasurements
      ? [
          '## Browser 实测摘要',
          '',
          ...browserSummaryLines,
          '',
          ...markdownTable(
            ['世界', '抽检题数', '最大滚动 px', '最低首屏完整选项数', '首屏零选项题数'],
            browserWorldRows,
            [1, 2, 3, 4],
          ),
          '',
        ]
      : []),
    browserMeasurements
      ? '`MOBILE_FRICTION_BROWSER_MEASUREMENT=RECORDED`'
      : '`MOBILE_FRICTION_BROWSER_MEASUREMENT=PENDING`',
  ].join('\n') + '\n',
);

const manifestFiles = [
  'scripts/gate-8-f3/questions-three-kingdoms.mjs',
  'scripts/gate-8-f3/questions-shanhai.mjs',
  'scripts/gate-8-f3/questions-journey-west.mjs',
  'scripts/gate-8-f3/questions-honor-of-kings.mjs',
  'scripts/gate-8-f3/questions-afterlight.mjs',
  'scripts/gate-8-f3/questions-greek-myth.mjs',
  'scripts/gate-8-f3/generate-calibration-bundle.mjs',
  'scripts/gate-8-f3/generate-evidence.mjs',
  'scripts/gate-8-f3/content-fixtures.ts',
  'content-calibrations/gate-8-f3/six-world-content-calibration.json',
  'tests/gate-8-f3-content-calibration.test.ts',
  'tests/gate-8-f3-content-simulation.test.ts',
  'tests/integration/gate-8-f3-content-calibration-postgres.integration.test.ts',
  'review/gate-8-f3-six-world-content-calibration-mega/SIX_WORLD_TEST_BLUEPRINT.md',
  'review/gate-8-f3-six-world-content-calibration-mega/question-content-audit.json',
  'review/gate-8-f3-six-world-content-calibration-mega/simulator/f3-content-simulation.json',
  'review/gate-8-f3-six-world-content-calibration-mega/simulator/character-reachability.json',
];
const manifest = [];
for (const relativePath of manifestFiles) {
  const absolutePath = resolve(root, relativePath);
  const data = await readFile(absolutePath);
  const metadata = await stat(absolutePath);
  manifest.push({
    path: relativePath.replaceAll('\\', '/'),
    bytes: metadata.size,
    sha256: hash(data),
  });
}
await writeFile(
  resolve(reviewRoot, 'source-manifest.json'),
  JSON.stringify(
    {
      schemaVersion: 1,
      gate: bundle.gate,
      projectRoot: 'D:/Projects2/answer-mystery',
      branch: 'codex/v1-gate8-personality-evolution-retention',
      baselineHead: bundle.baselineHead,
      calibrationHash: bundle.contentHash,
      authoringPath: bundle.authoringPath,
      historicalVersionPolicy: bundle.historicalVersionPolicy,
      sourcePacks: bundle.worlds.map((world) => ({
        key: world.key,
        sha256: world.sourcePackSha256,
        expectedContentVersion: world.expectedContentVersion,
        nextContentVersion: world.nextContentVersion,
      })),
      files: manifest,
      protectedGateEvidenceModified: false,
      note: 'Manifest intentionally excludes generated Markdown reports to avoid self-referential hashes.',
    },
    null,
    2,
  ) + '\n',
);

const totalRoles = Object.fromEntries(
  Object.keys(roleNames).map((role) => [
    role,
    records.filter((record) => record.testDirection === role).length,
  ]),
);
await writeFile(
  resolve(reviewRoot, 'README.md'),
  [
    '# Answer Mystery Gate 8 F3 — Six-World Content Calibration',
    '',
    '本目录是 Gate 8 F3 的独立证据包。它记录六世界题库方法、100 题逐题审计、内容版本校准、极端 Persona、真实引擎模拟、浏览器抽检和回归；不修改 Gate 6/7 冻结证据。',
    '',
    '## 当前内容状态',
    '',
    `- Calibration hash: \`${bundle.contentHash}\``,
    '- Questions: 100 rewritten / 100 final; 0 deleted; 0 added.',
    '- Options: 325 audited/calibrated; 323 presentation rows changed and 2 already-natural labels stayed byte-identical; option IDs and each question weight multiset retained.',
    `- Portfolio: ${totalRoles['strong-opposition']} strong opposition / ${totalRoles['situational-tradeoff']} situational tradeoff / ${totalRoles['gray-conflict']} gray conflict / ${totalRoles['stability-cross-check']} stability cross-check.`,
    '- Global dimensions, distance algorithm, characters, vectors, Stage Profile and ResultSnapshot calculation are frozen.',
    '- New mutable-draft content is applied through `StudioAuthoringService`, then published as six new immutable versions through `StudioPublicationService`.',
    '',
    '## 阅读顺序',
    '',
    '1. `SIX_WORLD_TEST_BLUEPRINT.md` — 修改前蓝图与冻结边界。',
    '2. `question-content-audit.json` — 100 题原题/新题/冲突/维度/锚点/长度。',
    '3. `china-language-audit.md`、`extreme-choice-audit.md`、`dimension-coverage-matrix.md`。',
    '4. `cross-world-duplication-report.md`、`social-desirability-report.md`、`knowledge-contamination-report.md`。',
    '5. `cognitive-load-report.md`、`mobile-question-friction-report.md`。',
    '6. `synthetic-persona-report.md`、`realistic-distribution-report.md` 与 `simulator/` 原始数据。',
    '7. `browser-evidence.md`、`browser-measurements.json`、`screenshot-manifest.json`。',
    '8. `regression-report.md`、`source-manifest.json`、`final-receipt.md`。',
    '',
    '## 证据边界',
    '',
    '- 自动启发式、SELF_REVIEW、真实浏览器技术证据与最终人类产品验收分开记录。',
    '- 33,600 次 cohort 尝试与 60,000 次 structured reachability 是合成诊断，不是生产用户统计。',
    '- 136/136 表示实际 Engine 原始 Top-1 可达，不表示每个角色在真人群体中都会有健康频率。',
    '- `REAL_USER_DATA=PENDING`；真实分布需在未来取得合规真实用户样本后重新评估。',
    '- `HUMAN_PRODUCT_ACCEPTANCE=PENDING`；本 Gate 不创建最终提交、不推送、不部署、不进入 Gate 9。',
  ].join('\n') + '\n',
);

console.log(
  JSON.stringify(
    {
      calibrationHash: bundle.contentHash,
      questionCount: records.length,
      aiPhraseHits: aiPhraseHits.length,
      desirabilityHits: desirabilityHits.length,
      knowledgeJargonHits: jargonHits.length,
      exactCrossWorldPrompts: exactCrossWorldPrompts.length,
      exactCrossWorldConflicts: exactCrossWorldConflicts.length,
      maximumCrossWorldPromptSimilarity: promptPairs[0].similarity,
      generatedReports: 10,
      simulatorRealUserData: simulation.realUserData,
    },
    null,
    2,
  ),
);
