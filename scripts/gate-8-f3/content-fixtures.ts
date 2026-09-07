import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { StudioActor, StudioPersistence, TestAuthoringGraph } from '../../packages/domain/src';
import { StudioAuthoringService } from '../../packages/application/src';
import { studioCommandSchema } from '../../packages/schemas/src';
import { graphFromGate7Pack, readGate7Pack } from '../gate-7/content-fixtures';

export const GATE8_F3_KEYS = [
  'three-kingdoms',
  'shanhai',
  'journey-west',
  'honor-of-kings',
  'afterlight',
  'greek-myth',
] as const;

interface CalibrationWeight {
  readonly dimensionId: string;
  readonly weight: number;
}

interface CalibrationOption {
  readonly id: string;
  readonly stableKey: string;
  readonly sortOrder: number;
  readonly label: string;
  readonly description: string;
  readonly asset: string | null;
  readonly weights: readonly CalibrationWeight[];
}

interface CalibrationQuestion {
  readonly id: string;
  readonly stableKey: string;
  readonly sortOrder: number;
  readonly type: 'single-choice' | 'binary' | 'slider' | 'image-choice' | 'ranking' | 'allocation';
  readonly prompt: string;
  readonly context: string;
  readonly helperText: string;
  readonly required: boolean;
  readonly questionWeight: number;
  readonly presentation: unknown;
  readonly options: readonly CalibrationOption[];
}

interface CalibrationWorld {
  readonly key: (typeof GATE8_F3_KEYS)[number];
  readonly worldId: string;
  readonly testId: string;
  readonly testSlug: string;
  readonly expectedContentVersion: string;
  readonly nextContentVersion: string;
  readonly sourcePackSha256: string;
  readonly testValue: {
    readonly subtitle: string;
    readonly description: string;
    readonly estimatedMinutes: number;
    readonly experience: unknown;
  };
  readonly dimensionCoverage: Readonly<Record<string, number>>;
  readonly questions: readonly CalibrationQuestion[];
}

export interface Gate8F3CalibrationBundle {
  readonly schemaVersion: 1;
  readonly gate: 'GATE_8_F3_SIX_WORLD_CONTENT_CALIBRATION_MEGA';
  readonly baselineHead: string;
  readonly createdAt: string;
  readonly contentHash: string;
  readonly worlds: readonly CalibrationWorld[];
}

export interface ApplyGate8F3Result {
  readonly outcome: 'applied' | 'already_applied';
  readonly testsUpdated: number;
  readonly questionsUpdated: number;
  readonly optionsUpdated: number;
  readonly weightsUpdated: number;
}

function assertBundle(value: unknown): asserts value is Gate8F3CalibrationBundle {
  if (!value || typeof value !== 'object')
    throw new Error('Gate 8 F3 calibration must be an object');
  const bundle = value as Partial<Gate8F3CalibrationBundle>;
  if (
    bundle.schemaVersion !== 1 ||
    bundle.gate !== 'GATE_8_F3_SIX_WORLD_CONTENT_CALIBRATION_MEGA' ||
    typeof bundle.contentHash !== 'string' ||
    !Array.isArray(bundle.worlds) ||
    bundle.worlds.length !== GATE8_F3_KEYS.length
  )
    throw new Error('Gate 8 F3 calibration header is invalid');
  for (const key of GATE8_F3_KEYS) {
    const world = bundle.worlds.find((candidate) => candidate.key === key);
    if (!world || !Array.isArray(world.questions) || world.questions.length === 0)
      throw new Error(`Gate 8 F3 calibration is missing ${key}`);
    if (
      world.questions.some(
        (question: Partial<CalibrationQuestion>) =>
          !Array.isArray(question.options) || question.options.length < 2,
      )
    )
      throw new Error(`Gate 8 F3 calibration has an invalid ${key} question`);
  }
}

export function readGate8F3Calibration(): Gate8F3CalibrationBundle {
  const value: unknown = JSON.parse(
    readFileSync(
      resolve('content-calibrations/gate-8-f3/six-world-content-calibration.json'),
      'utf8',
    ),
  );
  assertBundle(value);
  return value;
}

/** Offline review graph only. Database publication still uses the Studio authoring service. */
export function graphFromGate8F3Calibration(
  key: (typeof GATE8_F3_KEYS)[number],
  bundle: Gate8F3CalibrationBundle = readGate8F3Calibration(),
): TestAuthoringGraph {
  const world = bundle.worlds.find((candidate) => candidate.key === key);
  if (!world) throw new Error(`Gate 8 F3 calibration is missing ${key}`);
  const baseline = graphFromGate7Pack(readGate7Pack(key));
  const questions = new Map(world.questions.map((question) => [question.id, question]));
  const baselineWeight = new Map(
    baseline.optionWeights.map((weight) => [`${weight.optionId}:${weight.dimensionId}`, weight]),
  );
  return {
    ...baseline,
    test: {
      ...baseline.test,
      subtitle: world.testValue.subtitle,
      description: world.testValue.description,
      estimatedMinutes: world.testValue.estimatedMinutes,
      experience: world.testValue.experience as TestAuthoringGraph['test']['experience'],
    },
    questions: baseline.questions.map((question) => {
      const desired = questions.get(question.id);
      if (!desired) throw new Error(`Gate 8 F3 calibration is missing ${question.id}`);
      const options = new Map(desired.options.map((option) => [option.id, option]));
      return {
        ...question,
        stableKey: desired.stableKey,
        sortOrder: desired.sortOrder,
        type: desired.type,
        prompt: desired.prompt,
        context: desired.context,
        helperText: desired.helperText,
        required: desired.required,
        questionWeight: desired.questionWeight,
        presentation:
          desired.presentation as TestAuthoringGraph['questions'][number]['presentation'],
        options: question.options.map((option) => {
          const calibrated = options.get(option.id);
          if (!calibrated) throw new Error(`Gate 8 F3 calibration is missing ${option.id}`);
          return {
            ...option,
            stableKey: calibrated.stableKey,
            sortOrder: calibrated.sortOrder,
            label: calibrated.label,
            description: calibrated.description,
            asset: calibrated.asset,
          };
        }),
      };
    }),
    optionWeights: world.questions.flatMap((question) =>
      question.options.flatMap((option) =>
        option.weights.map((weight) => {
          const baselineEntry = baselineWeight.get(`${option.id}:${weight.dimensionId}`);
          return {
            optionId: option.id,
            dimensionId: weight.dimensionId,
            weight: weight.weight,
            createdAt: baselineEntry?.createdAt ?? baseline.test.createdAt,
            updatedAt: baselineEntry?.updatedAt ?? baseline.test.updatedAt,
          };
        }),
      ),
    ),
  };
}

function comparable(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(comparable).join(',')}]`;
  return `{${Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, item]) => `${JSON.stringify(key)}:${comparable(item)}`)
    .join(',')}}`;
}

function weightsEqual(
  current: readonly { readonly dimensionId: string; readonly weight: number }[],
  desired: readonly CalibrationWeight[],
): boolean {
  const normalize = (
    values: readonly { readonly dimensionId: string; readonly weight: number }[],
  ) =>
    [...values]
      .map(({ dimensionId, weight }) => ({ dimensionId, weight }))
      .sort((left, right) => left.dimensionId.localeCompare(right.dimensionId));
  return comparable(normalize(current)) === comparable(normalize(desired));
}

export async function applyGate8F3Calibration(
  persistence: StudioPersistence,
  actor: StudioActor,
  bundle: Gate8F3CalibrationBundle = readGate8F3Calibration(),
): Promise<ApplyGate8F3Result> {
  const authoring = new StudioAuthoringService({ persistence });
  let testsUpdated = 0;
  let questionsUpdated = 0;
  let optionsUpdated = 0;
  let weightsUpdated = 0;

  for (const world of bundle.worlds) {
    const initial = await authoring.snapshot();
    const test = initial.tests.find((candidate) => candidate.id === world.testId);
    if (!test || test.worldId !== world.worldId || test.slug !== world.testSlug)
      throw new Error(`Gate 8 F3 expected versioned Test ${world.testId}`);
    const contentVersion = test.experience?.contentVersion;
    if (![world.expectedContentVersion, world.nextContentVersion].includes(contentVersion ?? ''))
      throw new Error(
        `Gate 8 F3 ${world.key} expected ${world.expectedContentVersion} or ${world.nextContentVersion}, found ${contentVersion ?? 'none'}`,
      );

    for (const desiredQuestion of world.questions) {
      const currentQuestion = initial.questions.find(
        (candidate) => candidate.id === desiredQuestion.id && candidate.testId === world.testId,
      );
      if (!currentQuestion) throw new Error(`Gate 8 F3 expected Question ${desiredQuestion.id}`);
      const questionValue = {
        stableKey: desiredQuestion.stableKey,
        sortOrder: desiredQuestion.sortOrder,
        type: desiredQuestion.type,
        presentation: desiredQuestion.presentation,
        prompt: desiredQuestion.prompt,
        context: desiredQuestion.context,
        helperText: desiredQuestion.helperText,
        required: desiredQuestion.required,
        questionWeight: desiredQuestion.questionWeight,
      };
      const currentQuestionValue = {
        stableKey: currentQuestion.stableKey,
        sortOrder: currentQuestion.sortOrder,
        type: currentQuestion.type,
        presentation: currentQuestion.presentation,
        prompt: currentQuestion.prompt,
        context: currentQuestion.context,
        helperText: currentQuestion.helperText,
        required: currentQuestion.required,
        questionWeight: currentQuestion.questionWeight,
      };
      if (comparable(currentQuestionValue) !== comparable(questionValue)) {
        await authoring.execute(
          actor,
          studioCommandSchema.parse({
            action: 'updateQuestion',
            id: currentQuestion.id,
            expectedRevision: currentQuestion.revision,
            value: questionValue,
          }),
        );
        questionsUpdated += 1;
      }

      for (const desiredOption of desiredQuestion.options) {
        const currentOption = initial.options.find(
          (candidate) =>
            candidate.id === desiredOption.id && candidate.questionId === desiredQuestion.id,
        );
        if (!currentOption) throw new Error(`Gate 8 F3 expected Option ${desiredOption.id}`);
        const optionValue = {
          stableKey: desiredOption.stableKey,
          sortOrder: desiredOption.sortOrder,
          label: desiredOption.label,
          description: desiredOption.description,
          asset: desiredOption.asset,
        };
        const currentOptionValue = {
          stableKey: currentOption.stableKey,
          sortOrder: currentOption.sortOrder,
          label: currentOption.label,
          description: currentOption.description,
          asset: currentOption.asset,
        };
        let currentRevision = currentOption.revision;
        if (comparable(currentOptionValue) !== comparable(optionValue)) {
          await authoring.execute(
            actor,
            studioCommandSchema.parse({
              action: 'updateOption',
              id: currentOption.id,
              expectedRevision: currentRevision,
              value: optionValue,
            }),
          );
          currentRevision += 1;
          optionsUpdated += 1;
        }
        const currentWeights = initial.optionWeights.filter(
          (weight) => weight.optionId === currentOption.id,
        );
        if (!weightsEqual(currentWeights, desiredOption.weights)) {
          await authoring.execute(
            actor,
            studioCommandSchema.parse({
              action: 'replaceOptionWeights',
              optionId: currentOption.id,
              expectedRevision: currentRevision,
              weights: desiredOption.weights.map(({ dimensionId, weight }) => ({
                dimensionId,
                weight,
              })),
            }),
          );
          weightsUpdated += 1;
        }
      }
    }

    const beforeTestUpdate = await authoring.snapshot();
    const currentTest = beforeTestUpdate.tests.find((candidate) => candidate.id === world.testId)!;
    const testValue = {
      experience: world.testValue.experience,
      slug: currentTest.slug,
      name: currentTest.name,
      subtitle: world.testValue.subtitle,
      description: world.testValue.description,
      testType: currentTest.testType,
      estimatedMinutes: world.testValue.estimatedMinutes,
      coverAsset: currentTest.coverAsset,
      heroAsset: currentTest.heroAsset,
      locale: currentTest.locale,
      algorithmVersion: currentTest.algorithmVersion,
    };
    const currentTestValue = {
      experience: currentTest.experience,
      slug: currentTest.slug,
      name: currentTest.name,
      subtitle: currentTest.subtitle,
      description: currentTest.description,
      testType: currentTest.testType,
      estimatedMinutes: currentTest.estimatedMinutes,
      coverAsset: currentTest.coverAsset,
      heroAsset: currentTest.heroAsset,
      locale: currentTest.locale,
      algorithmVersion: currentTest.algorithmVersion,
    };
    if (comparable(currentTestValue) !== comparable(testValue)) {
      await authoring.execute(
        actor,
        studioCommandSchema.parse({
          action: 'updateTest',
          id: currentTest.id,
          expectedRevision: currentTest.revision,
          value: testValue,
        }),
      );
      testsUpdated += 1;
    }
  }

  const finalSnapshot = await authoring.snapshot();
  for (const world of bundle.worlds) {
    const test = finalSnapshot.tests.find((candidate) => candidate.id === world.testId);
    if (test?.experience?.contentVersion !== world.nextContentVersion)
      throw new Error(`Gate 8 F3 failed to mark ${world.key} as calibrated`);
    for (const desired of world.questions) {
      const question = finalSnapshot.questions.find((candidate) => candidate.id === desired.id);
      if (question?.prompt !== desired.prompt || question.context !== desired.context)
        throw new Error(`Gate 8 F3 failed to persist ${desired.id}`);
    }
  }

  return {
    outcome:
      testsUpdated + questionsUpdated + optionsUpdated + weightsUpdated === 0
        ? 'already_applied'
        : 'applied',
    testsUpdated,
    questionsUpdated,
    optionsUpdated,
    weightsUpdated,
  };
}
