import type {
  Answer,
  AttemptPublicationBinding,
  TestAttempt,
} from '@answer-mystery/domain/cloud-identity';
import type { PublishedVersionBinding } from '@answer-mystery/domain/studio-authoring';
import { adaptTypedAnswers, type EngineModel } from '@answer-mystery/personality-engine';
import type {
  WorldExperienceSpec,
  QuestionPresentationConfig,
  CharacterProfile,
} from '@answer-mystery/domain';
import type { PublishedRuntimeDefinition } from './published-content-service';
import {
  FORMAL_THREE_KINGDOMS_CONTENT,
  resolvePublishedThreeKingdomsV1,
  THREE_KINGDOMS_ENGINE_MODEL,
} from './three-kingdoms';

export interface PublishedAttemptResolver {
  find(testSlug: string, versionNumber?: number): Promise<PublishedRuntimeDefinition | undefined>;
  findByBinding(binding: PublishedVersionBinding): Promise<PublishedRuntimeDefinition | undefined>;
}

export interface AttemptRuntimeOption {
  readonly asset?: string | null;
  readonly id: string;
  readonly label: string;
  readonly description: string;
}

export interface AttemptRuntimeQuestion {
  readonly type?: string;
  readonly presentation?: QuestionPresentationConfig | null;
  readonly id: string;
  readonly prompt: string;
  readonly context: string;
  readonly helperText: string;
  readonly required: boolean;
  readonly options: readonly AttemptRuntimeOption[];
}

export interface AttemptRuntimeIdentity {
  readonly profile?: CharacterProfile | null;
  readonly id: string;
  readonly displayName: string;
  readonly shortTitle: string;
  readonly fourKeywords: readonly [string, string, string, string];
  readonly oneLineResult: string;
  readonly threeReasons: readonly [string, string, string];
  readonly shareLine: string;
  readonly portraitAsset: string | null;
}

export interface AttemptRuntimeDefinition {
  readonly dimensionEndpoints?: Readonly<Record<string, readonly [string, string]>>;
  readonly experience?: WorldExperienceSpec | null;
  readonly publicationId: string | null;
  readonly publicationVersion: number;
  readonly world: {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly description: string;
    readonly themeKey: string;
    readonly coverAsset: string | null;
    readonly heroAsset: string | null;
  };
  readonly test: {
    readonly id: string;
    readonly slug: string;
    readonly name: string;
    readonly subtitle: string;
    readonly description: string;
    readonly locale: string;
    readonly estimatedMinutes: number;
    readonly coverAsset: string | null;
    readonly heroAsset: string | null;
  };
  readonly testVersionId: string;
  readonly modelVersionId: string;
  readonly resultTemplateVersionId: string;
  readonly questions: readonly AttemptRuntimeQuestion[];
  readonly identities: readonly AttemptRuntimeIdentity[];
  readonly engineModel: EngineModel;
}

function tuple4(values: readonly string[]): readonly [string, string, string, string] | undefined {
  return values.length === 4 ? [values[0]!, values[1]!, values[2]!, values[3]!] : undefined;
}

function tuple3(values: readonly string[]): readonly [string, string, string] | undefined {
  return values.length >= 3 ? [values[0]!, values[1]!, values[2]!] : undefined;
}

export function attemptRuntimeFromPublished(
  definition: PublishedRuntimeDefinition,
): AttemptRuntimeDefinition | undefined {
  const testSnapshot = definition.testVersion.snapshot;
  const templates = new Map(
    definition.resultTemplateVersion.snapshot.templates.map((template) => [
      template.characterId,
      template,
    ]),
  );
  const identities: AttemptRuntimeIdentity[] = [];
  for (const character of definition.modelVersion.snapshot.characters) {
    const template = templates.get(character.id);
    const fourKeywords = tuple4(template?.keywords ?? character.keywords);
    const threeReasons = tuple3(template?.whyLines ?? []);
    if (!template || !fourKeywords || !threeReasons) return undefined;
    identities.push({
      id: character.id,
      displayName: character.name,
      shortTitle: character.shortTitle,
      fourKeywords,
      oneLineResult: template.tagline || character.summary,
      threeReasons,
      shareLine: template.shareLine,
      portraitAsset: character.portraitAsset,
      ...(character.profile ? { profile: character.profile } : {}),
    });
  }

  return {
    publicationId: definition.publication.id,
    ...(testSnapshot.test.experience ? { experience: testSnapshot.test.experience } : {}),
    ...(testSnapshot.test.experience
      ? {
          dimensionEndpoints: Object.fromEntries(
            definition.modelVersion.snapshot.localDimensions.map((d) => [
              d.stableKey,
              [d.lowLabel, d.highLabel] as const,
            ]),
          ),
        }
      : {}),
    publicationVersion: definition.publication.versionNumber,
    world: {
      id: testSnapshot.world.id,
      slug: testSnapshot.world.slug,
      name: testSnapshot.world.name,
      description: testSnapshot.world.shortDescription,
      themeKey: testSnapshot.world.themeKey,
      coverAsset: testSnapshot.world.coverAsset,
      heroAsset: testSnapshot.world.heroAsset,
    },
    test: {
      id: testSnapshot.test.id,
      slug: testSnapshot.test.slug,
      name: testSnapshot.test.name,
      subtitle: testSnapshot.test.subtitle,
      description: testSnapshot.test.description,
      locale: testSnapshot.test.locale,
      estimatedMinutes: testSnapshot.test.estimatedMinutes,
      coverAsset: testSnapshot.test.coverAsset,
      heroAsset: testSnapshot.test.heroAsset,
    },
    testVersionId: definition.testVersion.id,
    modelVersionId: definition.modelVersion.id,
    resultTemplateVersionId: definition.resultTemplateVersion.id,
    questions: testSnapshot.questions.map((question) => ({
      id: question.id,
      type: question.type,
      ...(question.presentation ? { presentation: question.presentation } : {}),
      prompt: question.prompt,
      context: question.context,
      helperText: question.helperText,
      required: question.required,
      options: question.options.map((option) => ({
        id: option.id,
        label: option.label,
        description: option.description,
        asset: option.asset,
      })),
    })),
    identities,
    engineModel: definition.engineModel,
  };
}

export function canonicalThreeKingdomsRuntime(): AttemptRuntimeDefinition {
  const content = FORMAL_THREE_KINGDOMS_CONTENT;
  return {
    publicationId: null,
    publicationVersion: 1,
    world: {
      id: content.versions.worldId,
      slug: 'three-kingdoms',
      name: content.world.displayName,
      description: content.world.description,
      themeKey: 'echo-threshold',
      coverAsset: 'gate-1b-world-three-kingdoms-threshold',
      heroAsset: 'gate-1b-world-three-kingdoms-threshold',
    },
    test: {
      id: content.versions.testId,
      slug: 'three-kingdoms',
      name: content.test.displayName,
      subtitle: '十二次乱世抉择',
      description: content.test.introduction,
      locale: 'zh-CN',
      estimatedMinutes: 4,
      coverAsset: 'gate-1b-world-three-kingdoms-threshold',
      heroAsset: 'gate-1b-world-three-kingdoms-threshold',
    },
    testVersionId: content.versions.testVersion,
    modelVersionId: content.versions.modelVersion,
    resultTemplateVersionId: content.versions.resultTemplateVersion,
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
    identities: content.characters.map((character) => ({
      id: character.characterId,
      displayName: character.displayName,
      shortTitle: character.basicResult.fourKeywords.join(' · '),
      fourKeywords: character.basicResult.fourKeywords,
      oneLineResult: character.basicResult.oneLineResult,
      threeReasons: character.basicResult.threeReasons,
      shareLine: `我的三国身份更接近${character.displayName}。`,
      portraitAsset:
        character.characterId === 'zhuge-liang'
          ? 'gate-1b-zhuge-liang-luminous-relief'
          : 'gate-1b-world-three-kingdoms-threshold',
    })),
    engineModel: THREE_KINGDOMS_ENGINE_MODEL,
  };
}

export async function resolveCurrentAttemptRuntime(
  testSlug: string,
  resolver?: PublishedAttemptResolver,
): Promise<AttemptRuntimeDefinition | undefined> {
  if (!resolver) return testSlug === 'three-kingdoms' ? canonicalThreeKingdomsRuntime() : undefined;
  const published = await resolver.find(testSlug);
  return published ? attemptRuntimeFromPublished(published) : undefined;
}

export async function resolvePinnedAttemptRuntime(
  attempt: TestAttempt,
  resolver?: PublishedAttemptResolver,
): Promise<AttemptRuntimeDefinition | undefined> {
  if (resolvePublishedThreeKingdomsV1(attempt)) return canonicalThreeKingdomsRuntime();
  if (!resolver) return undefined;
  const published = await resolver.findByBinding({
    testId: attempt.testId,
    testVersionId: attempt.testVersion,
    modelVersionId: attempt.modelVersion,
    resultTemplateVersionId: attempt.resultTemplateVersion,
  });
  return published ? attemptRuntimeFromPublished(published) : undefined;
}

export function publicationBindingForAttempt(
  definition: AttemptRuntimeDefinition,
  attemptId: string,
  createdAt: string,
): AttemptPublicationBinding | null {
  return definition.publicationId
    ? {
        attemptId,
        publicationId: definition.publicationId,
        testVersionId: definition.testVersionId,
        modelVersionId: definition.modelVersionId,
        resultTemplateVersionId: definition.resultTemplateVersionId,
        createdAt,
      }
    : null;
}

export function runtimeQuestion(
  definition: AttemptRuntimeDefinition,
  questionId: string,
): AttemptRuntimeQuestion | undefined {
  return definition.questions.find((question) => question.id === questionId);
}

export function orderedCompleteRuntimeAnswers<
  T extends Pick<Answer, 'questionId' | 'optionId' | 'response'>,
>(definition: AttemptRuntimeDefinition, answers: readonly T[]): readonly T[] | null {
  const byQuestion = new Map<string, T>();
  for (const answer of answers) {
    const question = runtimeQuestion(definition, answer.questionId);
    if (!question || byQuestion.has(answer.questionId) || !validRuntimeAnswer(definition, answer)) {
      return null;
    }
    byQuestion.set(answer.questionId, answer);
  }
  if (definition.questions.some((question) => question.required && !byQuestion.has(question.id))) {
    return null;
  }
  return definition.questions.flatMap((question) => {
    const answer = byQuestion.get(question.id);
    return answer ? [answer] : [];
  });
}

export function runtimeQuestionConfigs(definition: AttemptRuntimeDefinition) {
  return definition.questions.map((q) => ({
    questionId: q.id,
    type: q.type ?? 'single-choice',
    presentation: q.presentation,
  }));
}

export function validRuntimeAnswer(
  definition: AttemptRuntimeDefinition,
  answer: Pick<Answer, 'questionId' | 'optionId' | 'response'>,
): boolean {
  try {
    adaptTypedAnswers(definition.engineModel, runtimeQuestionConfigs(definition), [answer]);
    return true;
  } catch {
    return false;
  }
}
