import type { GenderPreference, TestAuthoringGraph } from '@answer-mystery/domain';
import type { Answer } from '@answer-mystery/domain/cloud-identity';
import {
  scoreTypedAttempt,
  selectPreferredCharacter,
  type TypedAnswerInput,
} from '@answer-mystery/personality-engine';
import { attemptRecordDtoSchema } from '@answer-mystery/schemas';
import { engineModelFromGraph } from './studio-graph';
import { publishedSnapshots } from './studio-publication-service';
import type { AttemptRuntimeDefinition } from './attempt-runtime-definition';
import {
  buildResultExperience,
  presentationForAnswer,
  verifyPresentationReplay,
} from './runtime-experience';
import { findWorldCharacterExample } from './world-experience-example';
import { StudioApplicationError } from './studio-errors';

/** Read-only preview. Does not create publications, attempts, snapshots, rewards or user records. */
export function buildStudioExperiencePreview(
  graph: TestAuthoringGraph,
  characterId: string,
  preference: GenderPreference,
  example?: readonly TypedAnswerInput[],
) {
  if (!graph.test.experience)
    throw new StudioApplicationError('VALIDATION_FAILED', '此预览需要完整 World Experience 规格。');
  const candidate = graph.characters.find((c) => c.id === characterId);
  if (!candidate?.profile) throw new StudioApplicationError('NOT_FOUND', '找不到此人物完整档案。');
  if (
    preference !== 'unrestricted' &&
    graph.test.experience.genderPreferenceMode === 'enabled' &&
    !candidate.profile.genderPreferenceEligibility.includes(preference)
  )
    throw new StudioApplicationError(
      'VALIDATION_FAILED',
      '此人物不属于所选明确性别偏好；请改为不限或选择对应人物。',
    );
  const typedAnswers = example ?? findWorldCharacterExample(graph, characterId);
  if (!typedAnswers)
    throw new StudioApplicationError(
      'VALIDATION_FAILED',
      '未找到能实际命中此人物的确定性示例；请在 Simulator 检查模型。系统不会强制改写 Engine 结果。',
    );
  const snapshots = publishedSnapshots(graph),
    engineModel = engineModelFromGraph(graph);
  const identities = snapshots.model.characters.map((c) => {
    const template = snapshots.result.templates.find((t) => t.characterId === c.id)!;
    return {
      id: c.id,
      displayName: c.name,
      shortTitle: c.shortTitle,
      fourKeywords: c.keywords as readonly [string, string, string, string],
      oneLineResult: template.tagline,
      threeReasons: template.whyLines as readonly [string, string, string],
      shareLine: template.shareLine,
      portraitAsset: c.portraitAsset,
      profile: c.profile,
    };
  });
  const definition: AttemptRuntimeDefinition = {
    publicationId: null,
    publicationVersion: 1,
    world: { ...snapshots.test.world, description: snapshots.test.world.shortDescription },
    test: snapshots.test.test,
    testVersionId: engineModel.test.testVersion,
    modelVersionId: engineModel.modelVersion,
    resultTemplateVersionId: `draft-result-${graph.test.revision}`,
    questions: snapshots.test.questions,
    identities,
    engineModel,
    experience: graph.test.experience,
    dimensionEndpoints: Object.fromEntries(
      graph.localDimensions.map((d) => [d.stableKey, [d.lowLabel, d.highLabel] as const]),
    ),
  };
  const answers: Answer[] = [];
  for (const [index, input] of typedAnswers.entries()) {
    const value = {
      ...input,
      response: input.response ?? undefined,
      id: `preview-answer-${index}`,
      attemptId: 'studio-preview',
      answeredAt: '2026-08-28T00:00:00.000Z',
    };
    answers.push({
      ...value,
      presentationSnapshot: presentationForAnswer(definition, answers, value),
    });
  }
  verifyPresentationReplay(definition, answers);
  const { score, contributions } = scoreTypedAttempt(
    engineModel,
    graph.questions.map((q) => ({ questionId: q.id, type: q.type, presentation: q.presentation })),
    typedAnswers,
  );
  const selection = selectPreferredCharacter(
    score.topMatches,
    identities.map((c) => c.profile!),
    preference,
    graph.test.experience.genderPreferenceMode,
    graph.test.experience.minPreferredGenderCandidates,
  );
  if (selection.selected.characterId !== characterId)
    throw new StudioApplicationError('VALIDATION_FAILED', '示例不再命中指定人物，请重新运行诊断。');
  const profile = buildResultExperience(definition, answers, score, contributions, preference),
    identity = identities.find((c) => c.id === characterId)!;
  const record = attemptRecordDtoSchema.parse({
    attemptId: 'studio-preview',
    testId: graph.test.id,
    testVersion: definition.testVersionId,
    genderPreference: preference,
    status: 'completed',
    currentQuestionIndex: answers.length - 1,
    saved: false,
    claimedFromGuest: false,
    answers: answers.map((a) => ({
      questionId: a.questionId,
      optionId: a.optionId,
      response: a.response,
      presentationSnapshot: a.presentationSnapshot,
    })),
    result: {
      characterId,
      displayName: identity.displayName,
      similarity: selection.selected.similarity,
      displaySimilarity: Math.round(selection.selected.similarity * 10) / 10,
      fourKeywords: identity.fourKeywords,
      oneLineResult: identity.oneLineResult,
      threeReasons: profile.matchEvidence.map((e) => e.explanation),
      characterTitle: identity.shortTitle,
      shareLine: identity.shareLine,
      portraitAsset: identity.portraitAsset,
      experience: profile,
    },
  });
  return {
    kind: 'studio-experience-preview' as const,
    readOnly: true as const,
    draftRevision: graph.test.revision,
    definition: {
      publication: { id: `draft-preview-${graph.test.id}`, versionNumber: 1 },
      testVersion: {
        id: definition.testVersionId,
        testId: graph.test.id,
        snapshot: snapshots.test,
      },
      modelVersion: { id: definition.modelVersionId },
      resultTemplateVersion: { id: definition.resultTemplateVersionId },
    },
    record,
  };
}
