import type { ResultEvidence, ResultExperienceSnapshot } from '@answer-mystery/domain';
import {
  dimensionBehaviorTitleFor,
  dimensionChoiceContextFor,
  dimensionTendencyFor,
} from '../../_lib/dimension-copy';

export interface ResultWhyProjection {
  readonly id: string;
  readonly title: string;
  readonly explanation: string;
  readonly questionPrompt: string;
  readonly answerLabel: string;
  readonly answerTendency: string;
}

export interface ResultDifferenceProjection {
  readonly id: string;
  readonly title: string;
  readonly explanation: string;
}

export interface ResultTendencyProjection {
  readonly id: string;
  readonly label: string;
  readonly tendency: string;
}

export interface ResultRelatedCharacterProjection {
  readonly id: string;
  readonly displayName: string;
  readonly portraitAsset: string | null;
  readonly similarity: number;
  readonly reason: string;
}

export interface ResultExperienceProjection {
  readonly why: readonly ResultWhyProjection[];
  readonly differences: readonly ResultDifferenceProjection[];
  readonly tendencies: readonly ResultTendencyProjection[];
  readonly relatedCharacters: readonly ResultRelatedCharacterProjection[];
}

export function roundResultSimilarity(value: number): number {
  return Math.round(value);
}

export function productizeResultSourceNote(value: string): string {
  return value
    .replaceAll('人格与战术向量', '人物特点与行动倾向')
    .replaceAll('角色向量', '人物倾向映射')
    .replaceAll('向量', '倾向映射')
    .replaceAll('原始排名', '初始匹配顺序')
    .replaceAll('RMS 距离', '倾向差异')
    .replaceAll('维度距离', '倾向差异')
    .replaceAll('阈值', '判断边界')
    .replaceAll('权重', '影响程度');
}

function isDimension(dimensionId: string, shortId: string) {
  return dimensionId === shortId || dimensionId.endsWith(`.${shortId}`);
}

function differenceTitleFor(
  item: Pick<ResultEvidence, 'dimensionId' | 'userValue' | 'characterValue'>,
  characterName: string,
  sameDirection: boolean,
) {
  if (!sameDirection) return dimensionBehaviorTitleFor(item.dimensionId, item.userValue);

  if (isDimension(item.dimensionId, 'dominance')) {
    return item.userValue < item.characterValue
      ? '你会主动掌控，但不一定急着把力度推满'
      : '你会主动掌控，也更愿意把局面往前推';
  }
  if (isDimension(item.dimensionId, 'desireVsResponsibility')) {
    return item.userValue < item.characterValue
      ? `你比${characterName}更愿意先听见自己的欲望`
      : '你也承认欲望，但会多顾一层责任';
  }

  const relativeTendency = dimensionTendencyFor(
    item.dimensionId,
    item.userValue >= item.characterValue ? 100 : 0,
  );
  return `方向相近，但你更靠近「${relativeTendency}」`;
}

function differenceExplanationFor(
  item: Pick<ResultEvidence, 'dimensionId' | 'userValue' | 'characterValue'>,
  characterName: string,
  index: number,
) {
  const userTendency = dimensionTendencyFor(item.dimensionId, item.userValue);
  const characterTendency = dimensionTendencyFor(item.dimensionId, item.characterValue);
  const context = dimensionChoiceContextFor(item.dimensionId);
  const sameDirection = userTendency === characterTendency;
  const relativeTendency = dimensionTendencyFor(
    item.dimensionId,
    item.userValue >= item.characterValue ? 100 : 0,
  );

  if (!sameDirection) {
    const explanations = [
      `${context}，你会先「${userTendency}」，${characterName}则更偏向「${characterTendency}」。你们在这里优先照顾的是不同事情。`,
      `${characterName}更容易「${characterTendency}」，你的答案却把「${userTendency}」放在前面。${context}，你们的选择顺序并不一样。`,
      `${context}，你的答案落在「${userTendency}」这一边，而${characterName}会走向「${characterTendency}」。这就是你们在这个局面里的分岔。`,
    ];
    return explanations[index % explanations.length];
  }

  if (isDimension(item.dimensionId, 'desireVsResponsibility')) {
    return relativeTendency === '承认自己的欲望'
      ? `你和${characterName}的方向都靠近「${userTendency}」，但你还为自己的真实感受多留了一点位置。当自己的欲望和需要承担的责任撞在一起时，你会更早让这份感受进入决定。`
      : `你和${characterName}的方向都靠近「${userTendency}」，但你会更早接住需要负责的部分。当自己的欲望和需要承担的责任撞在一起时，你的选择更往责任这一边靠了一点。`;
  }

  const explanations = [
    `${context}，你和${characterName}都会「${userTendency}」。不过，你的选择又多留了一点「${relativeTendency}」的分量；你们相似的是方向，不同的是推进程度。`,
    `你们都把重心放在「${userTendency}」这一边。到了具体选择里，你比${characterName}更倾向「${relativeTendency}」，所以做法并不会完全重合。`,
    `方向虽然同样靠近「${userTendency}」，分寸却不一样。${context}，你的回答比${characterName}多顾了一层「${relativeTendency}」。`,
  ];
  return explanations[index % explanations.length];
}

function relatedReason(
  profileKeywords: readonly string[],
  profileTraits: readonly string[],
  relatedKeywords: readonly string[],
) {
  const shared = relatedKeywords.find(
    (keyword) => profileKeywords.includes(keyword) || profileTraits.includes(keyword),
  );
  const representative = shared ?? relatedKeywords[0];
  return representative
    ? `你们都更容易表现出「${representative}」的一面。`
    : '你们在关键选择里的行动节奏比较接近。';
}

export function buildResultExperienceProjection(
  experience: ResultExperienceSnapshot,
): ResultExperienceProjection {
  const characterName = experience.characterProfile.displayName;
  const why = experience.matchEvidence.slice(0, 3).map((item, index) => {
    const tendency = dimensionTendencyFor(item.dimensionId, item.userValue);
    const context = dimensionChoiceContextFor(item.dimensionId);
    const explanations = [
      `${context}，你把「${tendency}」放在了更靠前的位置。${characterName}也不太会忽略这一点，这是你们最先对上的地方。`,
      `你没有把另一种做法当成唯一答案。${context}，你会选择「${tendency}」。${characterName}也为这种处理方式留了位置。`,
      `${context}，你的答案更像是在说：「${tendency}」。这和${characterName}的相似之处，落在具体取舍上，而不是一个抽象标签。`,
    ];
    return {
      id: item.dimensionId,
      title: dimensionBehaviorTitleFor(item.dimensionId, item.userValue),
      explanation: explanations[index % explanations.length],
      questionPrompt: item.questionPrompt,
      answerLabel: item.answerLabel,
      answerTendency: `这道选择更靠近「${tendency}」这一边。`,
    };
  });

  const displayedDifferences = [...experience.contrastEvidence.slice(0, 3)];
  if (displayedDifferences.length < 3) {
    const displayedIds = new Set(displayedDifferences.map((item) => item.dimensionId));
    const additionalDifferences = experience.vectorComparison
      .filter((item) => !displayedIds.has(item.dimensionId))
      .slice()
      .sort(
        (left, right) =>
          Math.abs(right.userValue - right.characterValue) -
          Math.abs(left.userValue - left.characterValue),
      )
      .slice(0, 3 - displayedDifferences.length)
      .map((item) => ({
        ...item,
        difference: item.userValue - item.characterValue,
        trait: '',
        questionId: '',
        questionPrompt: '',
        answerLabel: '',
        explanation: '',
      }));
    displayedDifferences.push(...additionalDifferences);
  }

  const differences = displayedDifferences.map((item, index) => {
    const sameDirection =
      dimensionTendencyFor(item.dimensionId, item.userValue) ===
      dimensionTendencyFor(item.dimensionId, item.characterValue);
    return {
      id: item.dimensionId,
      title: differenceTitleFor(item, characterName, sameDirection),
      explanation: differenceExplanationFor(item, characterName, index),
    };
  });

  const tendencies = experience.vectorComparison.map((item) => ({
    id: item.dimensionId,
    label: item.label,
    tendency: dimensionTendencyFor(item.dimensionId, item.userValue),
  }));

  const relatedCharacters = experience.relatedCharacters.slice(0, 3).map((character) => ({
    id: character.characterId,
    displayName: character.displayName,
    portraitAsset: character.portraitAsset,
    similarity: roundResultSimilarity(character.similarity),
    reason: relatedReason(
      experience.characterProfile.keywords,
      experience.characterProfile.traits,
      character.keywords,
    ),
  }));

  return { why, differences, tendencies, relatedCharacters };
}
