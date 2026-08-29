import {
  advanceBranchState,
  presentQuestion,
  type GenderPreference,
  type QuestionPresentationSnapshot,
  type ResultEvidence,
  type ResultExperienceSnapshot,
} from '@answer-mystery/domain';
import type { Answer } from '@answer-mystery/domain/cloud-identity';
import {
  adaptTypedAnswers,
  responseForAnswer,
  selectPreferredCharacter,
  type ResponseContribution,
  type ScoreResult,
} from '@answer-mystery/personality-engine';
import type { AttemptRuntimeDefinition } from './attempt-runtime-definition';

export function branchStateBefore(
  definition: AttemptRuntimeDefinition,
  answers: readonly Pick<Answer, 'questionId' | 'optionId' | 'response'>[],
  questionIndex = definition.questions.length,
) {
  let state = { ...definition.experience?.initialBranchState };
  for (const q of definition.questions.slice(0, questionIndex)) {
    const answer = answers.find((a) => a.questionId === q.id);
    if (!answer) {
      if (Object.keys(state).length) throw new Error('BRANCH_ANSWERS_MUST_BE_CHRONOLOGICAL');
      continue;
    }
    state = {
      ...advanceBranchState(
        q.presentation,
        responseForAnswer(
          { questionId: q.id, type: q.type ?? 'single-choice', presentation: q.presentation },
          answer,
        ),
        state,
      ),
    };
  }
  return state;
}

export function presentationForAnswer(
  definition: AttemptRuntimeDefinition,
  answers: readonly Answer[],
  answer: Pick<Answer, 'questionId' | 'optionId' | 'response'>,
): QuestionPresentationSnapshot {
  const index = definition.questions.findIndex((q) => q.id === answer.questionId);
  const q = definition.questions[index];
  if (!q) throw new Error('UNKNOWN_QUESTION');
  if (
    Object.keys(definition.experience?.initialBranchState ?? {}).length &&
    answers.some(
      (a) => definition.questions.findIndex((other) => other.id === a.questionId) > index,
    )
  )
    throw new Error('BRANCH_PAST_DECISION_LOCKED');
  const before = branchStateBefore(definition, answers, index);
  const presented = presentQuestion(q, before);
  const after = advanceBranchState(
    q.presentation,
    responseForAnswer(
      { questionId: q.id, type: q.type ?? 'single-choice', presentation: q.presentation },
      answer,
    ),
    before,
  );
  return {
    schemaVersion: 1,
    testVersion: definition.testVersionId,
    questionId: q.id,
    ...presented,
    stateBefore: before,
    stateAfter: after,
  };
}

const dimensionLabels: Readonly<Record<string, string>> = {
  socialEnergy: '社交动能',
  exploration: '探索倾向',
  decisionWarmth: '决策温度',
  structure: '行动秩序',
  risk: '风险姿态',
  dominance: '主导倾向',
  principle: '原则弹性',
  stress: '压力节奏',
};
const dimensionEnds: Readonly<Record<string, readonly [string, string]>> = {
  socialEnergy: ['独立蓄能', '在协作中获得动能'],
  exploration: ['信任已验证的办法', '走向未知'],
  decisionWarmth: ['先做理性权衡', '优先感受他人的处境'],
  structure: ['临场应变', '事先建立秩序'],
  risk: ['保留安全余量', '承担不确定性'],
  dominance: ['配合与支持', '主动组织局面'],
  principle: ['灵活权衡', '守住既定原则'],
  stress: ['敏锐感受压力', '稳定恢复节奏'],
};

export function buildResultExperience(
  definition: AttemptRuntimeDefinition,
  answers: readonly Answer[],
  score: ScoreResult,
  contributions: readonly ResponseContribution[],
  preference: GenderPreference,
): ResultExperienceSnapshot {
  const experience = definition.experience;
  if (!experience) throw new Error('WORLD_EXPERIENCE_REQUIRED');
  const profiles = definition.identities.flatMap((identity) =>
    identity.profile ? [identity.profile] : [],
  );
  const selection = selectPreferredCharacter(
    score.topMatches,
    profiles,
    preference,
    experience.genderPreferenceMode,
    experience.minPreferredGenderCandidates,
  );
  const selected = definition.identities.find((c) => c.id === selection.selected.characterId)!;
  const profile = selected.profile;
  if (!profile) throw new Error('PUBLISHED_CHARACTER_PROFILE_REQUIRED');
  const adapted = adaptTypedAnswers(
    definition.engineModel,
    definition.questions.map((q) => ({
      questionId: q.id,
      type: q.type ?? 'single-choice',
      presentation: q.presentation,
    })),
    answers,
  );
  const byDifference = [...selection.selected.dimensionContributions].sort(
    (a, b) =>
      a.absoluteDifference - b.absoluteDifference || a.dimensionId.localeCompare(b.dimensionId),
  );
  const usedEvidenceQuestions = new Set<string>();
  const evidence = (
    dimension: (typeof byDifference)[number],
    contrast: boolean,
  ): ResultEvidence => {
    const targetDirection = Math.sign(
      contrast ? dimension.userValue - dimension.characterValue : dimension.userValue - 50,
    );
    const signals = contributions
      .filter((c) => c.effects[dimension.dimensionId] !== undefined && c.questionWeight > 0)
      .flatMap((c) => {
        const question = adapted.model.test.questions.find((q) => q.questionId === c.questionId)!;
        const values = question.options.map(
          (option) =>
            option.weights.find((weight) => weight.dimensionId === dimension.dimensionId)?.effect ??
            0,
        );
        const min = Math.min(...values),
          max = Math.max(...values);
        if (max === min) return [];
        const value = ((c.effects[dimension.dimensionId] - min) / (max - min)) * 100;
        return [
          {
            contribution: c,
            value,
            aligned: Math.sign(value - 50) === targetDirection,
            strength: Math.abs(value - 50) * c.questionWeight,
          },
        ];
      })
      .sort(
        (a, b) =>
          Number(b.aligned) - Number(a.aligned) ||
          Number(usedEvidenceQuestions.has(a.contribution.questionId)) -
            Number(usedEvidenceQuestions.has(b.contribution.questionId)) ||
          b.strength - a.strength ||
          a.contribution.questionId.localeCompare(b.contribution.questionId),
      );
    const signal = signals[0];
    const strongest = signal?.contribution;
    if (!signal || !strongest) throw new Error('EVIDENCE_REQUIRES_ACTUAL_ANSWER_SIGNAL');
    usedEvidenceQuestions.add(strongest.questionId);
    const q = definition.questions.find((q) => q.id === strongest.questionId)!;
    const stored = answers.find((a) => a.questionId === q.id)!;
    const response = strongest.response;
    const labelFor = (id: string) => q.options.find((option) => option.id === id)?.label ?? id;
    const answerLabel =
      'optionId' in response
        ? labelFor(response.optionId)
        : response.type === 'slider'
          ? `${response.value}（${q.presentation?.slider?.lowLabel}—${q.presentation?.slider?.highLabel}）`
          : response.type === 'ranking'
            ? response.optionIds.map(labelFor).join(' → ')
            : Object.entries(response.allocations)
                .map(([id, n]) => `${labelFor(id)} ${n}${q.presentation?.allocation?.unit ?? ''}`)
                .join('；');
    const label =
      dimensionLabels[dimension.dimensionId] ??
      definition.engineModel.test.localDimensions?.find((d) => d.id === dimension.dimensionId)
        ?.label ??
      dimension.dimensionId;
    const trait = profile.traitDimensions[dimension.dimensionId]?.[0];
    if (!trait) throw new Error('CHARACTER_TRAIT_DIMENSION_MAPPING_REQUIRED');
    const difference = dimension.userValue - dimension.characterValue;
    const endpoints = definition.dimensionEndpoints?.[dimension.dimensionId] ??
      dimensionEnds[dimension.dimensionId] ?? ['该维度的低端倾向', '该维度的高端倾向'];
    const direction = endpoints[difference >= 0 ? 1 : 0];
    const answerDirection =
      Math.abs(signal.value - 50) < 0.001 ? '两端之间' : endpoints[signal.value >= 50 ? 1 : 0];
    const answerExplanation = `在「${stored.presentationSnapshot?.prompt ?? q.prompt}」中，你选择「${answerLabel}」。这题的信号位于${answerDirection}（${signal.value.toFixed(1)}）。`;
    const explanation = contrast
      ? Math.abs(difference) < 0.001
        ? `${answerExplanation}在${label}上，你与${profile.displayName}本次呈现的倾向几乎一致；这不意味着你的经历与这个人物相同。`
        : `${answerExplanation}综合本次回答，你在${label}上比${profile.displayName}更倾向于${direction}：你的 ${dimension.userValue.toFixed(1)} 与人物的 ${dimension.characterValue.toFixed(1)} 相差 ${Math.abs(difference).toFixed(1)}。差异对应人物档案中的「${trait}」，不表示能力高低。`
      : `${answerExplanation}综合本次回答，你的${label}为 ${dimension.userValue.toFixed(1)}，接近${profile.displayName}在「${trait}」上的参照值 ${dimension.characterValue.toFixed(1)}，差值 ${Math.abs(difference).toFixed(1)}。`;
    return {
      dimensionId: dimension.dimensionId,
      label,
      userValue: dimension.userValue,
      characterValue: dimension.characterValue,
      difference,
      trait,
      questionId: q.id,
      questionPrompt: stored.presentationSnapshot?.prompt ?? q.prompt,
      answerLabel,
      explanation,
    };
  };
  return {
    schemaVersion: 1,
    characterProfile: profile,
    worldExperience: experience,
    preference,
    selectedPrimaryCharacterId: selected.id,
    selectedRawRank: selection.selectedRawRank,
    preferenceDiagnostics: selection.diagnostics,
    rawTopMatches: score.topMatches.map(({ characterId, distance, similarity }) => ({
      characterId,
      distance,
      similarity,
    })),
    vectorComparison: selection.selected.dimensionContributions.map((d) => ({
      dimensionId: d.dimensionId,
      label:
        dimensionLabels[d.dimensionId] ??
        definition.engineModel.test.localDimensions?.find((local) => local.id === d.dimensionId)
          ?.label ??
        d.dimensionId,
      userValue: d.userValue,
      characterValue: d.characterValue,
    })),
    matchEvidence: byDifference.slice(0, 3).map((d) => evidence(d, false)),
    contrastEvidence: [...byDifference]
      .reverse()
      .slice(0, 2)
      .map((d) => evidence(d, true)),
    relatedCharacters: score.topMatches
      .filter((m) => m.characterId !== selected.id)
      .slice(0, 3)
      .map((m) => {
        const c = definition.identities.find((c) => c.id === m.characterId)!;
        return {
          characterId: c.id,
          displayName: c.displayName,
          identityLine: c.profile?.identityLine ?? c.shortTitle,
          similarity: m.similarity,
          portraitAsset: c.portraitAsset,
          keywords: c.fourKeywords,
        };
      }),
  };
}

/** Verify the historical presentation against its immutable publication, never current content. */
export function verifyPresentationReplay(
  definition: AttemptRuntimeDefinition,
  answers: readonly Answer[],
): void {
  if (!definition.experience) return;
  const prefix: Answer[] = [];
  const canonical = (value: unknown): string =>
    JSON.stringify(value, (_key, item) =>
      item && typeof item === 'object' && !Array.isArray(item)
        ? Object.fromEntries(Object.entries(item).sort(([a], [b]) => a.localeCompare(b)))
        : item,
    );
  for (const question of definition.questions) {
    const answer = answers.find((entry) => entry.questionId === question.id);
    if (!answer) continue;
    const expected = presentationForAnswer(definition, prefix, answer);
    if (canonical(expected) !== canonical(answer.presentationSnapshot))
      throw new Error('PRESENTATION_REPLAY_MISMATCH');
    prefix.push(answer);
  }
}
