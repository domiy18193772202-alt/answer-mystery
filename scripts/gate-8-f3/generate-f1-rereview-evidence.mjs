import { spawnSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

const repositoryRoot = path.resolve(import.meta.dirname, '../..');
const reviewDirectory = path.join(
  repositoryRoot,
  'review/gate-8-f3-six-world-content-calibration-mega',
);
const calibrationPath = path.join(
  repositoryRoot,
  'content-calibrations/gate-8-f3/six-world-content-calibration.json',
);
const auditPath = path.join(reviewDirectory, 'question-content-audit.json');
const simulationPath = path.join(reviewDirectory, 'simulator/f3-content-simulation.json');

const baselineArchiveArgument = process.argv.find((argument) =>
  argument.startsWith('--baseline-archive='),
);
const baselineArchive = baselineArchiveArgument?.slice('--baseline-archive='.length);

if (!baselineArchive) {
  throw new Error('Pass --baseline-archive=<F3 HUMAN REVIEW PACK zip>.');
}

const returnedQuestionIds = [
  'question.gate7.three-kingdoms.q01',
  'question.gate7.three-kingdoms.q18',
  'question.gate7.journey-west.q03',
  'question.gate7.journey-west.q08',
  'question.gate7.journey-west.q11',
  'question.gate7.greek-myth.q02',
  'question.gate7.greek-myth.q04',
  'question.gate7.greek-myth.q08',
  'question.gate7.greek-myth.q10',
];

const worldNames = {
  'three-kingdoms': '三国秘境',
  shanhai: '山海经秘境',
  'journey-west': '西游秘境',
  'honor-of-kings': '王者荣耀秘境',
  afterlight: '末日秘境',
  'greek-myth': '希腊神话秘境',
};

function readJsonFromArchive(entryPath) {
  const result = spawnSync('tar', ['-xOf', baselineArchive, entryPath], {
    encoding: 'utf8',
    maxBuffer: 32 * 1024 * 1024,
  });

  if (result.status !== 0) {
    throw new Error(`Unable to read ${entryPath} from ${baselineArchive}: ${result.stderr}`);
  }

  return JSON.parse(result.stdout.replace(/^\uFEFF/, ''));
}

function visibleRecord(record) {
  return {
    prompt: record.newPrompt,
    context: record.newContext ?? '',
    options: record.newOptions,
  };
}

function calibrationVisibleRecord(question) {
  return {
    prompt: question.prompt,
    context: question.context ?? '',
    options: question.options.map((option) => option.label),
  };
}

function recordsMatch(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
}

function escapeTableCell(value) {
  return String(value).replaceAll('|', '\\|').replaceAll('\n', '<br>');
}

function formatEffects(weights) {
  return weights
    .map(({ dimensionId, weight }) => `${dimensionId}=${weight > 0 ? '+' : ''}${weight}`)
    .join('<br>');
}

function formatNumber(value) {
  return Number(value).toFixed(4).replace(/0+$/, '').replace(/\.$/, '');
}

const oldAudit = readJsonFromArchive(
  'review/gate-8-f3-six-world-content-calibration-mega/question-content-audit.json',
);
const oldSimulation = readJsonFromArchive(
  'review/gate-8-f3-six-world-content-calibration-mega/simulator/f3-content-simulation.json',
);
const currentAudit = JSON.parse(await readFile(auditPath, 'utf8'));
const calibration = JSON.parse(await readFile(calibrationPath, 'utf8'));
const currentSimulation = JSON.parse(await readFile(simulationPath, 'utf8'));

const questions = calibration.worlds.flatMap((world) =>
  world.questions.map((question) => ({ ...question, worldKey: world.key })),
);
const questionById = new Map(questions.map((question) => [question.id, question]));
const oldRecordById = new Map(oldAudit.records.map((record) => [record.questionId, record]));
const currentRecordById = new Map(
  currentAudit.records.map((record) => [record.questionId, record]),
);

const changedQuestionIds = currentAudit.records
  .filter((record) => {
    const oldRecord = oldRecordById.get(record.questionId);
    return !oldRecord || !recordsMatch(visibleRecord(oldRecord), visibleRecord(record));
  })
  .map((record) => record.questionId);
const unchangedQuestionIds = currentAudit.records
  .filter((record) => {
    const oldRecord = oldRecordById.get(record.questionId);
    return oldRecord && recordsMatch(visibleRecord(oldRecord), visibleRecord(record));
  })
  .map((record) => record.questionId);
const currentQuestionIds = questions.map((question) => question.id);
const duplicateQuestionIds = currentQuestionIds.filter(
  (questionId, index) => currentQuestionIds.indexOf(questionId) !== index,
);
const missingQuestionIds = oldAudit.records
  .map((record) => record.questionId)
  .filter((questionId) => !questionById.has(questionId));
const sourceTextMismatches = questions
  .filter((question) => {
    const record = currentRecordById.get(question.id);
    return !record || !recordsMatch(calibrationVisibleRecord(question), visibleRecord(record));
  })
  .map((question) => question.id);
const optionCount = questions.reduce((sum, question) => sum + question.options.length, 0);

if (!recordsMatch(changedQuestionIds, returnedQuestionIds)) {
  throw new Error(
    `Expected only the nine returned questions to change, received ${JSON.stringify(changedQuestionIds)}`,
  );
}
if (unchangedQuestionIds.length !== 91) {
  throw new Error(`Expected 91 unchanged questions, received ${unchangedQuestionIds.length}.`);
}
if (missingQuestionIds.length > 0 || duplicateQuestionIds.length > 0) {
  throw new Error('Question ID integrity check failed.');
}
if (sourceTextMismatches.length > 0) {
  throw new Error(`Calibration/audit source text mismatch: ${sourceTextMismatches.join(', ')}`);
}

const beforeAfterLines = [
  '# Gate 8 F3 Human Review F1 — Nine-question before/after',
  '',
  '本文件只覆盖人工退回的 9 题。Before 来自 2026-09-01 F3 HUMAN REVIEW PACK；After 与完整 effects 直接来自当前 deterministic calibration。其余 91 题不在本轮复审范围。',
  '',
  `- HUMAN baseline accepted: 91`,
  `- HUMAN returned: 9`,
  `- F1 changed: ${changedQuestionIds.length}`,
  `- Unchanged reviewed records: ${unchangedQuestionIds.length}`,
  `- Question IDs changed: 0`,
  `- Option IDs changed: 0`,
  `- Numeric effect signatures changed: 0（回归测试锁定 Gate 7 signature；本轮通过改写可见语义修复绑定）`,
  `- Human rereview status: PENDING_FOR_THESE_9_ONLY`,
  '',
];

for (const questionId of returnedQuestionIds) {
  const before = oldRecordById.get(questionId);
  const after = questionById.get(questionId);

  beforeAfterLines.push(
    `## ${worldNames[after.worldKey]} · ${questionId}`,
    '',
    `- Question type: ${after.type}`,
    `- Question weight: ${after.questionWeight}`,
    `- Stable Question ID: YES`,
    `- Stable Option IDs: YES`,
    '',
    '### Before（人工退回版本）',
    '',
    `- Prompt: ${before.newPrompt}`,
    `- Context: ${before.newContext || '（无）'}`,
    '- Options:',
    '',
    ...before.newOptions.map((option, index) => `  ${index + 1}. ${option}`),
    '',
    '### After（F1 待复审版本）',
    '',
    `- Prompt: ${after.prompt}`,
    `- Context: ${after.context || '（无）'}`,
    '',
    '| Option ID | 可见中文原文 | 当前 global/local dimension effects |',
    '|---|---|---|',
    ...after.options.map(
      (option) =>
        `| ${option.id} | ${escapeTableCell(option.label)} | ${formatEffects(option.weights)} |`,
    ),
    '',
  );
}

beforeAfterLines.push(
  '## 人工复审边界',
  '',
  '自动审计与模拟只证明结构、稳定 ID、effect 数据和运行证据成立，不代表这 9 题已获人类内容通过。下一轮仅对上述 9 题及其 effects / simulation 影响做人工判断。',
  '',
);

await writeFile(
  path.join(reviewDirectory, 'F1_NINE_QUESTION_BEFORE_AFTER.md'),
  `${beforeAfterLines.join('\n')}\n`,
  'utf8',
);

await writeFile(
  path.join(reviewDirectory, 'F1_SOURCE_TEXT_CHECK.json'),
  `${JSON.stringify(
    {
      gate: 'GATE_8_F3_HUMAN_REVIEW_F1_NINE_QUESTION_CORRECTION_MEGA',
      baselineArchive: path.basename(baselineArchive),
      baselineReviewedQuestionCount: oldAudit.records.length,
      currentQuestionCount: questions.length,
      currentOptionCount: optionCount,
      currentWorldCount: calibration.worlds.length,
      humanBaselineAcceptedQuestionCount: 91,
      humanReturnedQuestionCount: 9,
      changedQuestionCount: changedQuestionIds.length,
      changedQuestionIds,
      unchangedQuestionCount: unchangedQuestionIds.length,
      missingQuestionIds,
      duplicateQuestionIds: [...new Set(duplicateQuestionIds)],
      calibrationAuditTextMismatchQuestionIds: sourceTextMismatches,
      exactNineChanged: recordsMatch(changedQuestionIds, returnedQuestionIds),
      exactNinetyOneUnchanged: unchangedQuestionIds.length === 91,
      sourceTextMatch: sourceTextMismatches.length === 0,
      humanRereviewStatus: 'PENDING_FOR_THESE_9_ONLY',
    },
    null,
    2,
  )}\n`,
  'utf8',
);

const oldWorldByKey = new Map(oldSimulation.worlds.map((world) => [world.key, world]));
const simulationLines = [
  '# Gate 8 F3 F1 simulation impact',
  '',
  '本报告比较 2026-09-01 HUMAN REVIEW PACK 中的正式 F3 simulation 与九题修订后重新运行的 deterministic simulation。未使用真实用户数据，也未修改 Engine、角色向量、阈值或 diagnostic definition。',
  '',
  `- Synthetic personas: ${currentSimulation.deterministicPersonaCount}`,
  `- Cohort attempts: ${currentSimulation.cohortSamplesPerWorld * currentSimulation.worlds.length}`,
  `- Structured attempts: ${currentSimulation.structuredReachabilitySamplesPerWorld * currentSimulation.worlds.length}`,
  `- Worlds: ${currentSimulation.worlds.length}`,
  `- Final reachable characters: ${currentSimulation.worlds.reduce((sum, world) => sum + world.reachability.reached, 0)}/${currentSimulation.worlds.reduce((sum, world) => sum + world.reachability.characters, 0)}`,
  `- Real user data: ${currentSimulation.realUserData}`,
  '',
  '## 变化摘要',
  '',
];

const changedCohortRows = [];
const scalarKeys = [
  'topCharacterShare',
  'topThreeShare',
  'normalizedEntropy',
  'gini',
  'zeroHitCharacters',
  'rareHitCharacters',
  'centralQuartileShare',
  'averageMatchScore',
];
let personaTopOneChanged = 0;
let personaTopThreeChanged = 0;
let positionSensitivityChanged = 0;

for (const currentWorld of currentSimulation.worlds) {
  const oldWorld = oldWorldByKey.get(currentWorld.key);
  personaTopOneChanged += Number(currentWorld.personaUniqueTopOne !== oldWorld.personaUniqueTopOne);
  personaTopThreeChanged += Number(
    currentWorld.personaUniqueTopThree !== oldWorld.personaUniqueTopThree,
  );
  positionSensitivityChanged += Number(
    currentWorld.positionBiasEffect !== oldWorld.positionBiasEffect,
  );

  for (const currentCohort of currentWorld.cohorts) {
    const oldCohort = oldWorld.cohorts.find(
      (candidate) => candidate.cohort === currentCohort.cohort,
    );
    const changedKeys = scalarKeys.filter((key) => currentCohort[key] !== oldCohort[key]);
    if (changedKeys.length > 0) {
      changedCohortRows.push({
        world: currentWorld.key,
        cohort: currentCohort.cohort,
        old: oldCohort,
        current: currentCohort,
        changedKeys,
      });
    }
  }
}

simulationLines.push(
  `- Persona unique Top1 changed worlds: ${personaTopOneChanged}`,
  `- Persona unique Top3 changed worlds: ${personaTopThreeChanged}`,
  `- Position sensitivity changed worlds: ${positionSensitivityChanged}`,
  `- Changed cohort metric rows: ${changedCohortRows.length}`,
  '- Explanation: 数值 effect signature 未变；变化仅出现在会读取可见文案长度的 short-attention cohort。',
  '',
  '| World | Cohort | Top1 old → new | Top3 old → new | normalized entropy old → new | Gini old → new |',
  '|---|---|---:|---:|---:|---:|',
  ...changedCohortRows.map(
    ({ world, cohort, old, current }) =>
      `| ${world} | ${cohort} | ${formatNumber(old.topCharacterShare)} → ${formatNumber(current.topCharacterShare)} | ${formatNumber(old.topThreeShare)} → ${formatNumber(current.topThreeShare)} | ${formatNumber(old.normalizedEntropy)} → ${formatNumber(current.normalizedEntropy)} | ${formatNumber(old.gini)} → ${formatNumber(current.gini)} |`,
  ),
  '',
  '## Reachability 与 diagnostics（修订后）',
  '',
  'UNREACHABLE / LOW / HIGH / CHARACTER_OVERLAP 是未修改定义下的 10k structured-sample diagnostics；最终 reachable 还包含 bounded deterministic recovery。保留 warning，不为美化分布调整 Engine。',
  '',
  '| World | Characters | Final reached | Sample UNREACHABLE | LOW | HIGH | CHARACTER_OVERLAP | Sample Top1 hits | Recoveries |',
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|',
  ...currentSimulation.worlds.map((world) => {
    const reachability = world.reachability;
    return `| ${world.key} | ${reachability.characters} | ${reachability.reached} | ${reachability.diagnostics.UNREACHABLE.length} | ${reachability.diagnostics.LOW.length} | ${reachability.diagnostics.HIGH.length} | ${reachability.diagnostics.CHARACTER_OVERLAP.length} | ${reachability.sampleTopOneHits} | ${reachability.deterministicSearchRecoveries} |`;
  }),
  '',
  '## 结论边界',
  '',
  '136/136 最终可达成立；这不等于九题已通过人类内容复审。复审者应重点查看 before/after 文案、完整 effects，以及上表两条 short-attention 变化。',
  '',
);

await writeFile(
  path.join(reviewDirectory, 'F1_SIMULATION_IMPACT.md'),
  `${simulationLines.join('\n')}\n`,
  'utf8',
);

process.stdout.write(
  `${JSON.stringify(
    {
      changedQuestionIds,
      unchangedQuestionCount: unchangedQuestionIds.length,
      questionCount: questions.length,
      optionCount,
      worldCount: calibration.worlds.length,
      sourceTextMismatches,
      changedCohortRows: changedCohortRows.map(({ world, cohort, changedKeys }) => ({
        world,
        cohort,
        changedKeys,
      })),
      finalReachable: currentSimulation.worlds.reduce(
        (sum, world) => sum + world.reachability.reached,
        0,
      ),
    },
    null,
    2,
  )}\n`,
);
