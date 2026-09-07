import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';

const KEYS = [
  'three-kingdoms',
  'shanhai',
  'journey-west',
  'honor-of-kings',
  'afterlight',
  'greek-myth',
];
const GLOBAL_DIMENSIONS = [
  'socialEnergy',
  'exploration',
  'decisionWarmth',
  'structure',
  'risk',
  'dominance',
  'principle',
  'stress',
];
const ROLES = new Set([
  'strong-opposition',
  'situational-tradeoff',
  'gray-conflict',
  'stability-cross-check',
]);
const createdAt = '2026-09-01T00:00:00.000Z';
const outputDirectory = new URL('../../content-calibrations/gate-8-f3/', import.meta.url);
const evidenceDirectory = new URL(
  '../../review/gate-8-f3-six-world-content-calibration-mega/',
  import.meta.url,
);

function stableJson(value) {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  return `{${Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
    .join(',')}}`;
}

function sha256(value) {
  return `sha256:${createHash('sha256').update(stableJson(value)).digest('hex')}`;
}

function chineseLength(value) {
  return [...value].length;
}

function rotate(items, amount) {
  return items.map((_, targetIndex) => items[(targetIndex + amount) % items.length]);
}

function rotationFor(type, questionIndex, worldIndex, optionCount) {
  if (type === 'slider' || optionCount < 2) return 0;
  const sequences = {
    2: [0, 1],
    3: [1, 0, 2],
    4: [2, 0, 3, 1],
  };
  const sequence =
    sequences[optionCount] ?? Array.from({ length: optionCount }, (_, index) => index);
  return sequence[(questionIndex + worldIndex * 2) % sequence.length];
}

function dimensionValue(option, dimensionId) {
  return option.weights.find((weight) => weight.dimensionId === dimensionId)?.weight ?? 0;
}

function anchorsFor(question, dimensions) {
  return dimensions.map((dimensionId) => {
    const values = question.options.map((option) => dimensionValue(option, dimensionId));
    const minimum = Math.min(...values);
    const maximum = Math.max(...values);
    if (minimum === maximum)
      throw new Error(`${question.id}: primary dimension ${dimensionId} is not measured`);
    const lowIndex = values.indexOf(minimum);
    const highIndex = values.indexOf(maximum);
    const candidates = (target) =>
      values.flatMap((value, index) =>
        value === target
          ? [
              {
                optionId: question.options[index].id,
                position: index + 1,
                label: question.options[index].label,
                weight: value,
              },
            ]
          : [],
      );
    return {
      dimensionId,
      low: {
        optionId: question.options[lowIndex].id,
        position: lowIndex + 1,
        label: question.options[lowIndex].label,
        weight: minimum,
        candidates: candidates(minimum),
      },
      high: {
        optionId: question.options[highIndex].id,
        position: highIndex + 1,
        label: question.options[highIndex].label,
        weight: maximum,
        candidates: candidates(maximum),
      },
    };
  });
}

function assertSourceQuestion(source, base, key, index) {
  const label = `${key} q${index + 1}`;
  if (!source || !base) throw new Error(`${label}: missing source or baseline question`);
  for (const property of ['prompt', 'context', 'scenarioConflict', 'testDirection', 'reviewNotes'])
    if (typeof source[property] !== 'string' || source[property].trim().length === 0)
      throw new Error(`${label}: ${property} is required`);
  if (!ROLES.has(source.testDirection)) throw new Error(`${label}: invalid test direction`);
  if (!Array.isArray(source.options) || source.options.length !== base.options.length)
    throw new Error(`${label}: option count must match the versioned baseline`);
  if (source.options.some((option) => typeof option !== 'string' || option.trim().length === 0))
    throw new Error(`${label}: every option needs visible behavior text`);
  if (
    new Set(source.options.map((option) => option.replaceAll(/\s/gu, ''))).size !==
    source.options.length
  )
    throw new Error(`${label}: duplicate options`);
  if (
    !Array.isArray(source.primaryDimensions) ||
    source.primaryDimensions.length === 0 ||
    source.primaryDimensions.some((dimension) => !GLOBAL_DIMENSIONS.includes(dimension))
  )
    throw new Error(`${label}: primary dimensions must use frozen global IDs`);
  if (
    !Array.isArray(source.secondaryDimensions) ||
    source.secondaryDimensions.some((dimension) => !GLOBAL_DIMENSIONS.includes(dimension))
  )
    throw new Error(`${label}: secondary dimensions must use frozen global IDs`);
  if (source.options.some((option) => /^(其他|都可以|看情况|不知道)[。！]?$/u.test(option.trim())))
    throw new Error(`${label}: escape option is not allowed`);
  const expectedVariants = base.presentation?.branch?.variants?.length ?? 0;
  if ((source.variants?.length ?? 0) !== expectedVariants)
    throw new Error(`${label}: branch variant count must remain ${expectedVariants}`);
}

function calibratedQuestion(base, source, worldIndex, questionIndex, selectedRotation) {
  const rotation =
    selectedRotation ?? rotationFor(base.type, questionIndex, worldIndex, base.options.length);
  const paired = base.options.map((option, index) => ({
    sourceOption: option,
    label: source.options[index],
  }));
  const rotated = rotate(paired, rotation);
  const targetBySourceOptionId = new Map(
    rotated.map((entry, targetIndex) => [entry.sourceOption.id, base.options[targetIndex].id]),
  );
  const presentation = structuredClone(base.presentation);
  presentation.sceneKind = source.scenarioConflict;
  presentation.decisionStructure = source.scenarioConflict;
  if (source.sliderLabels && presentation.slider)
    presentation.slider = { ...presentation.slider, ...source.sliderLabels };
  if (presentation.branch?.effects)
    presentation.branch.effects = presentation.branch.effects.map((effect) => ({
      ...effect,
      optionId: targetBySourceOptionId.get(effect.optionId),
    }));
  if (presentation.branch?.variants)
    presentation.branch.variants = presentation.branch.variants.map((variant, index) => ({
      ...variant,
      prompt: source.variants[index].prompt,
      context: source.variants[index].context,
    }));
  const options = base.options.map((target, targetIndex) => {
    const entry = rotated[targetIndex];
    return {
      id: target.id,
      stableKey: target.stableKey,
      sortOrder: target.sortOrder,
      label: entry.label,
      description: '',
      asset: entry.sourceOption.asset,
      weights: entry.sourceOption.weights.map((weight) => ({
        optionId: target.id,
        dimensionId: weight.dimensionId,
        weight: weight.weight,
      })),
    };
  });
  return {
    id: base.id,
    stableKey: base.stableKey,
    sortOrder: base.sortOrder,
    type: base.type,
    prompt: source.prompt,
    context: source.context,
    helperText: base.helperText,
    required: base.required,
    questionWeight: base.questionWeight,
    presentation,
    options,
    sourceAudit: {
      scenarioConflict: source.scenarioConflict,
      testDirection: source.testDirection,
      primaryDimensions: source.primaryDimensions,
      secondaryDimensions: source.secondaryDimensions,
      reviewNotes: source.reviewNotes,
      positionRotation: rotation,
    },
  };
}

function balanceKey(dimensionId, direction, optionCount) {
  return `${dimensionId}:${direction}:${optionCount}`;
}

function candidateBalanceScore(question, source, balance) {
  const anchors = anchorsFor(question, source.primaryDimensions);
  return anchors.reduce((score, anchor) => {
    for (const [direction, position] of [
      ['low', anchor.low.position],
      ['high', anchor.high.position],
    ]) {
      const key = balanceKey(anchor.dimensionId, direction, question.options.length);
      const counts = [...(balance.get(key) ?? Array(question.options.length).fill(0))];
      counts[position - 1]++;
      const average = counts.reduce((sum, count) => sum + count, 0) / counts.length;
      score += counts.reduce((sum, count) => sum + (count - average) ** 2, 0);
    }
    return score;
  }, 0);
}

function recordBalance(question, source, balance) {
  for (const anchor of anchorsFor(question, source.primaryDimensions))
    for (const [direction, position] of [
      ['low', anchor.low.position],
      ['high', anchor.high.position],
    ]) {
      const key = balanceKey(anchor.dimensionId, direction, question.options.length);
      const counts = [...(balance.get(key) ?? Array(question.options.length).fill(0))];
      counts[position - 1]++;
      balance.set(key, counts);
    }
}

function balancedQuestion(base, source, worldIndex, questionIndex, balance) {
  if (base.type === 'slider') {
    const question = calibratedQuestion(base, source, worldIndex, questionIndex, 0);
    recordBalance(question, source, balance);
    return question;
  }
  const preferred = rotationFor(base.type, questionIndex, worldIndex, base.options.length);
  const rotations = Array.from(
    { length: base.options.length },
    (_, offset) => (preferred + offset) % base.options.length,
  );
  const candidates = rotations.map((rotation) => {
    const question = calibratedQuestion(base, source, worldIndex, questionIndex, rotation);
    return { question, score: candidateBalanceScore(question, source, balance) };
  });
  candidates.sort((left, right) => left.score - right.score);
  const selected = candidates[0].question;
  recordBalance(selected, source, balance);
  return selected;
}

function languageAudit(question) {
  const promptChars = chineseLength(question.prompt);
  const contextChars = chineseLength(question.context);
  const optionChars = question.options.map((option) => chineseLength(option.label));
  const maximumOptionChars = Math.max(...optionChars);
  const totalVisibleChars =
    promptChars + contextChars + optionChars.reduce((sum, count) => sum + count, 0);
  return {
    promptChars,
    contextChars,
    optionChars,
    maximumOptionChars,
    totalVisibleChars,
    languageComplexity:
      promptChars <= 35 && contextChars <= 70 && maximumOptionChars <= 32
        ? 'PLAIN_SHORT'
        : 'REVIEWED_EXCEPTION',
    mobileLengthRisk:
      totalVisibleChars <= 170 && maximumOptionChars <= 32 ? 'LOW' : 'REVIEW_REQUIRED',
  };
}

const worlds = [];
const audits = [];
for (const [worldIndex, key] of KEYS.entries()) {
  const pack = JSON.parse(
    await readFile(
      new URL(`../../content-packs/gate-7/${key}.content-pack.json`, import.meta.url),
      'utf8',
    ),
  );
  const sourceModule = await import(`./questions-${key}.mjs`);
  const sourceQuestions = sourceModule.default;
  const metadata = sourceModule.metadata;
  if (metadata.key !== key || metadata.testId !== pack.test.id)
    throw new Error(`${key}: source metadata does not match the current Test identity`);
  if (sourceQuestions.length !== pack.questions.length)
    throw new Error(`${key}: calibrated question count must remain ${pack.questions.length}`);
  const positionBalance = new Map();
  const questions = sourceQuestions.map((source, index) => {
    const base = pack.questions[index];
    assertSourceQuestion(source, base, key, index);
    return balancedQuestion(base, source, worldIndex, index, positionBalance);
  });
  if (new Set(questions.map((question) => question.prompt)).size !== questions.length)
    throw new Error(`${key}: duplicate calibrated prompts`);
  const coverage = Object.fromEntries(
    GLOBAL_DIMENSIONS.map((dimensionId) => [
      dimensionId,
      questions.filter((question) => {
        const values = question.options.map((option) => dimensionValue(option, dimensionId));
        return Math.max(...values) > Math.min(...values);
      }).length,
    ]),
  );
  if (Object.values(coverage).some((count) => count < 5))
    throw new Error(
      `${key}: every frozen global dimension needs at least five measuring questions`,
    );
  const experience = {
    ...pack.test.experience,
    thesis: metadata.description,
    questionCount: questions.length,
    contentVersion: `gate8.f3.${key}.v1`,
  };
  const sourcePackHash = createHash('sha256')
    .update(
      await readFile(
        new URL(`../../content-packs/gate-7/${key}.content-pack.json`, import.meta.url),
      ),
    )
    .digest('hex');
  worlds.push({
    key,
    worldId: pack.world.id,
    testId: pack.test.id,
    testSlug: pack.test.slug,
    expectedContentVersion: pack.test.experience.contentVersion,
    nextContentVersion: experience.contentVersion,
    sourcePackSha256: sourcePackHash,
    testValue: {
      subtitle: metadata.subtitle,
      description: metadata.description,
      estimatedMinutes: metadata.estimatedMinutes,
      experience,
    },
    dimensionCoverage: coverage,
    questions: questions.map((question) => {
      const publishedQuestion = { ...question };
      delete publishedQuestion.sourceAudit;
      return publishedQuestion;
    }),
  });
  for (const [index, question] of questions.entries()) {
    const source = sourceQuestions[index];
    const base = pack.questions[index];
    const lengths = languageAudit(question);
    const anchors = anchorsFor(question, source.primaryDimensions);
    audits.push({
      world: key,
      questionId: question.id,
      testDirection: source.testDirection,
      scenarioConflict: source.scenarioConflict,
      primaryDimensions: source.primaryDimensions,
      secondaryDimensions: source.secondaryDimensions,
      extremeLowAvailable: anchors.every((anchor) => anchor.low.weight < anchor.high.weight),
      extremeHighAvailable: anchors.every((anchor) => anchor.high.weight > anchor.low.weight),
      anchors,
      socialDesirabilityRisk: 'LOW_EXPLICIT_COSTS_AND_NEUTRAL_LABELS',
      knowledgeRequirement:
        key === 'honor-of-kings'
          ? 'COMMON_TERMS_ONLY_NO_META_OR_HERO_KNOWLEDGE'
          : base.type === 'image-choice'
            ? 'NONE_IMAGE_HAS_EQUIVALENT_TEXT'
            : 'NONE_BEYOND_THE_SCENARIO',
      languageComplexity: lengths.languageComplexity,
      mobileLengthRisk: lengths.mobileLengthRisk,
      choiceDistinctness: 'REVIEWED_DISTINCT_BEHAVIORS',
      rewriteStatus: 'REWRITTEN_GATE8_F3',
      reviewNotes: source.reviewNotes,
      positionRotation: question.sourceAudit.positionRotation,
      lengths,
      oldPrompt: base.prompt,
      newPrompt: question.prompt,
      oldContext: base.context,
      newContext: question.context,
      oldOptions: base.options.map((option) => option.label),
      newOptions: question.options.map((option) => option.label),
    });
  }
}

const bundleWithoutHash = {
  schemaVersion: 1,
  gate: 'GATE_8_F3_SIX_WORLD_CONTENT_CALIBRATION_MEGA',
  baselineHead: '9b92169f9f40fefe06044b3394bf1c560edcbcdb',
  createdAt,
  authoringPath: 'StudioAuthoringService followed by StudioPublicationService',
  historicalVersionPolicy:
    'Update the mutable draft graph, publish a new immutable version, and retain all prior Attempt publication bindings and ResultSnapshots.',
  globalDimensions: GLOBAL_DIMENSIONS,
  worlds,
};
const bundle = { ...bundleWithoutHash, contentHash: sha256(bundleWithoutHash) };
const auditDocument = {
  schemaVersion: 1,
  gate: bundle.gate,
  generatedAt: createdAt,
  blueprint: 'SIX_WORLD_TEST_BLUEPRINT.md',
  questionCount: audits.length,
  records: audits,
};

await Promise.all([
  mkdir(outputDirectory, { recursive: true }),
  mkdir(evidenceDirectory, { recursive: true }),
]);
await Promise.all([
  writeFile(
    new URL('six-world-content-calibration.json', outputDirectory),
    `${JSON.stringify(bundle, null, 2)}\n`,
  ),
  writeFile(
    new URL('question-content-audit.json', evidenceDirectory),
    `${JSON.stringify(auditDocument, null, 2)}\n`,
  ),
]);

console.log(
  JSON.stringify(
    {
      contentHash: bundle.contentHash,
      worlds: worlds.map((world) => ({
        key: world.key,
        questions: world.questions.length,
        coverage: world.dimensionCoverage,
      })),
      auditRecords: audits.length,
    },
    null,
    2,
  ),
);
