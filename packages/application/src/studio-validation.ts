import {
  ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS,
  SUPPORTED_QUESTION_TYPES,
  type PublicationValidationFinding,
  type PublicationValidationReport,
  type TestAuthoringGraph,
} from '@answer-mystery/domain';
import { simulateModel, validateModel } from '@answer-mystery/personality-engine';
import { engineModelFromGraph } from './studio-graph';
import { validateWorldExperience } from './world-experience-quality';

const KNOWN_ALGORITHMS = new Set(['answer-mystery-weighted-rms-v1']);

function finding(
  code: string,
  severity: 'blocker' | 'warning',
  path: string,
  message: string,
): PublicationValidationFinding {
  return { code, severity, path, message };
}

function duplicates(values: readonly (string | number)[]): boolean {
  return new Set(values).size !== values.length;
}

export function validateStudioGraph(graph: TestAuthoringGraph): PublicationValidationReport {
  const blockers: PublicationValidationFinding[] = graph.integrityIssues.map((issue) => ({
    ...issue,
    severity: 'blocker',
  }));
  const warnings: PublicationValidationFinding[] = [];
  for (const issue of validateWorldExperience(graph))
    (issue.severity === 'blocker' ? blockers : warnings).push(issue);
  const dimensions = new Set<string>([
    ...graph.globalDimensions.map((dimension) => dimension.id),
    ...graph.localDimensions.map((dimension) => dimension.id),
  ]);
  const configuredDimensionWeights = new Set(
    graph.dimensionWeights.map((weight) => weight.dimensionId),
  );
  for (const dimensionId of dimensions) {
    if (!configuredDimensionWeights.has(dimensionId)) {
      blockers.push(
        finding(
          'MISSING_DIMENSION_WEIGHT',
          'blocker',
          `dimensions.${dimensionId}.modelWeight`,
          `维度 ${dimensionId} 缺少测试级模型权重。`,
        ),
      );
    }
  }
  for (const weight of graph.dimensionWeights) {
    if (!dimensions.has(weight.dimensionId)) {
      blockers.push(
        finding(
          'UNKNOWN_MODEL_DIMENSION',
          'blocker',
          `dimensions.${weight.dimensionId}.modelWeight`,
          `模型权重引用了不存在的维度 ${weight.dimensionId}。`,
        ),
      );
    }
  }
  const weightsByOption = new Map<string, typeof graph.optionWeights>();
  for (const weight of graph.optionWeights) {
    const current = weightsByOption.get(weight.optionId) ?? [];
    weightsByOption.set(weight.optionId, [...current, weight]);
    if (!dimensions.has(weight.dimensionId)) {
      blockers.push(
        finding(
          'UNKNOWN_DIMENSION',
          'blocker',
          `options.${weight.optionId}.weights.${weight.dimensionId}`,
          `选项 ${weight.optionId} 引用了不存在的维度。`,
        ),
      );
    }
  }

  if (!graph.world.name.trim() || !graph.world.slug.trim()) {
    blockers.push(finding('INVALID_WORLD', 'blocker', 'world', '世界名称与 slug 必须完整。'));
  }
  if (!graph.test.name.trim() || !graph.test.slug.trim()) {
    blockers.push(finding('INVALID_TEST', 'blocker', 'test', '测试名称与 slug 必须完整。'));
  }
  if (!KNOWN_ALGORITHMS.has(graph.test.algorithmVersion)) {
    blockers.push(
      finding('UNKNOWN_ALGORITHM', 'blocker', 'test.algorithmVersion', '测试使用了未知算法版本。'),
    );
  }
  if (graph.questions.length === 0) {
    blockers.push(finding('NO_QUESTIONS', 'blocker', 'questions', '这个测试还没有题目。'));
  }
  if (duplicates(graph.questions.map((question) => question.id))) {
    blockers.push(finding('DUPLICATE_QUESTION_ID', 'blocker', 'questions', '题目 ID 必须唯一。'));
  }
  if (duplicates(graph.questions.map((question) => question.stableKey))) {
    blockers.push(
      finding('DUPLICATE_QUESTION_KEY', 'blocker', 'questions', '题目稳定键必须唯一。'),
    );
  }
  if (duplicates(graph.questions.map((question) => question.sortOrder))) {
    blockers.push(
      finding('DUPLICATE_QUESTION_ORDER', 'blocker', 'questions', '题目顺序不能重复。'),
    );
  }

  for (const question of graph.questions) {
    if (!SUPPORTED_QUESTION_TYPES.includes(question.type as 'single-choice')) {
      blockers.push(
        finding(
          'UNSUPPORTED_QUESTION_TYPE',
          'blocker',
          `questions.${question.id}.type`,
          `题型 ${question.type} 尚未支持发布。`,
        ),
      );
    }
    if (question.required && question.options.length < 2) {
      blockers.push(
        finding(
          'INSUFFICIENT_OPTIONS',
          'blocker',
          `questions.${question.id}.options`,
          `题目“${question.prompt}”至少需要 2 个答案选项。`,
        ),
      );
    }
    if (duplicates(question.options.map((option) => option.id))) {
      blockers.push(
        finding('DUPLICATE_OPTION_ID', 'blocker', `questions.${question.id}`, '选项 ID 必须唯一。'),
      );
    }
    if (duplicates(question.options.map((option) => option.stableKey))) {
      blockers.push(
        finding(
          'DUPLICATE_OPTION_KEY',
          'blocker',
          `questions.${question.id}`,
          '选项稳定键必须唯一。',
        ),
      );
    }
    if (duplicates(question.options.map((option) => option.sortOrder))) {
      blockers.push(
        finding(
          'DUPLICATE_OPTION_ORDER',
          'blocker',
          `questions.${question.id}`,
          '选项顺序不能重复。',
        ),
      );
    }
    const questionSignal = question.options.reduce(
      (sum, option) =>
        sum +
        (weightsByOption.get(option.id) ?? []).reduce(
          (part, weight) => part + Math.abs(weight.weight),
          0,
        ),
      0,
    );
    if (questionSignal === 0) {
      warnings.push(
        finding(
          'QUESTION_NO_CONTRIBUTION',
          'warning',
          `questions.${question.id}`,
          `题目“${question.prompt}”不会改变任何维度。`,
        ),
      );
    }
    for (const option of question.options) {
      if ((weightsByOption.get(option.id) ?? []).every((weight) => weight.weight === 0)) {
        warnings.push(
          finding(
            'ZERO_SIGNAL_OPTION',
            'warning',
            `options.${option.id}`,
            `选项“${option.label}”没有维度贡献。`,
          ),
        );
      }
    }
  }

  if (graph.globalDimensions.length !== ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS.length) {
    blockers.push(
      finding(
        'GLOBAL_DIMENSION_REGISTRY_INCOMPLETE',
        'blocker',
        'dimensions',
        '正式八维注册表不完整。',
      ),
    );
  }
  if (graph.characters.length < 2) {
    blockers.push(
      finding('INSUFFICIENT_CHARACTERS', 'blocker', 'characters', '至少需要 2 个角色才能发布。'),
    );
  }
  const localDimensionIds = new Set(graph.localDimensions.map((dimension) => dimension.id));
  for (const character of graph.characters) {
    if (character.worldId !== graph.test.worldId) {
      blockers.push(
        finding(
          'CROSS_WORLD_CHARACTER',
          'blocker',
          `characters.${character.id}.worldId`,
          `${character.name} 与测试不属于同一世界。`,
        ),
      );
    }
    for (const vector of character.localVectors) {
      if (vector.testId !== graph.test.id || !localDimensionIds.has(vector.dimensionId)) {
        blockers.push(
          finding(
            'INVALID_LOCAL_CHARACTER_VECTOR_SCOPE',
            'blocker',
            `characters.${character.id}.localVectors.${vector.dimensionId}`,
            `${character.name} 的局部向量不属于当前测试。`,
          ),
        );
      }
    }
    const vectorIds = new Set(character.vectors.map((vector) => vector.dimensionId));
    for (const dimensionId of ANSWER_MYSTERY_GLOBAL_DIMENSION_IDS) {
      if (!vectorIds.has(dimensionId)) {
        blockers.push(
          finding(
            'MISSING_CHARACTER_DIMENSION',
            'blocker',
            `characters.${character.id}.vectors.${dimensionId}`,
            `${character.name} 缺少 ${dimensionId} 维度。`,
          ),
        );
      }
    }
    if (!character.resultTemplate) {
      blockers.push(
        finding(
          'MISSING_RESULT_TEMPLATE',
          'blocker',
          `characters.${character.id}.resultTemplate`,
          `${character.name} 缺少结果模板。`,
        ),
      );
    }
  }
  if (!graph.commercial) {
    blockers.push(
      finding('MISSING_COMMERCIAL_CONFIG', 'blocker', 'commercial', '测试缺少商业展示配置。'),
    );
  }

  if (blockers.length === 0) {
    const model = engineModelFromGraph(graph);
    const modelValidation = validateModel(model);
    for (const issue of modelValidation.issues) {
      blockers.push(finding(issue.code, 'blocker', issue.path, issue.message));
    }
    if (modelValidation.valid && !graph.test.experience) {
      const simulation = simulateModel({
        model,
        seed: 42,
        sampleCount: 1_000,
        strategy: 'structured_profiles',
      });
      for (const characterId of simulation.unreachableCharacters) {
        warnings.push(
          finding(
            'SIMULATION_UNREACHED',
            'warning',
            `characters.${characterId}`,
            `${characterId} 在本次 1,000 样本模拟中未命中；这是采样提示，不等同于数学不可达。`,
          ),
        );
      }
      for (const pair of simulation.characterPairDistances.filter(
        (candidate) => candidate.distance < 5,
      )) {
        warnings.push(
          finding(
            'ALMOST_DUPLICATE_CHARACTER_VECTOR',
            'warning',
            `characters.${pair.characterA}.${pair.characterB}`,
            `${pair.characterA} 与 ${pair.characterB} 的向量非常接近（距离 ${pair.distance.toFixed(2)}）。`,
          ),
        );
      }
    }
  }

  return {
    valid: blockers.length === 0,
    draftRevision: graph.test.revision,
    blockers,
    warnings,
  };
}
