import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { ResultExperienceSnapshot } from '../packages/domain/src/character-profile';
import {
  buildResultExperienceProjection,
  productizeResultSourceNote,
  roundResultSimilarity,
} from '../apps/client/app/_components/result/result-experience-projection';
import {
  dimensionBehaviorTitleFor,
  dimensionChoiceContextFor,
  dimensionTendencyFor,
} from '../apps/client/app/_lib/dimension-copy';

const source = (path: string) => readFileSync(resolve(path), 'utf8');

function experienceFixture(): ResultExperienceSnapshot {
  const evidence = [
    {
      dimensionId: 'dimension.gate7.honor-of-kings.riskDiveVsStableMacro',
      label: '切入与运营',
      userValue: 43.7,
      characterValue: 41,
      difference: 2.7,
      trait: '更看重切入时机',
      questionId: 'question-1',
      questionPrompt: '第一波兵线转到，队友发来河道有人的信号，你怎么做？',
      answerLabel: '在能同时看见兵线与入口的位置停留。',
      explanation: '这道题的信号位于冒险切入（0.0）。本次 43.7 / 人物 41.0 / 差值 2.7。',
    },
    {
      dimensionId: 'risk',
      label: '风险姿态',
      userValue: 38.7,
      characterValue: 67,
      difference: -28.3,
      trait: '先看清风险再行动',
      questionId: 'question-2',
      questionPrompt: '团战入口只短暂出现，你会怎么处理？',
      answerLabel: '先确认队友位置，再决定是否进入。',
      explanation: '内部计算 38.7 / 67.0。',
    },
    {
      dimensionId: 'dominance',
      label: '主导倾向',
      userValue: 63.1,
      characterValue: 61.8,
      difference: 1.3,
      trait: '在关键节点推动局面',
      questionId: 'question-3',
      questionPrompt: '双方都在等待机会时，你更可能怎么做？',
      answerLabel: '给出一个清楚的行动方向。',
      explanation: 'raw vector 63.1 distance 1.3。',
    },
    {
      dimensionId: 'structure',
      label: '行动秩序',
      userValue: 71.2,
      characterValue: 70.4,
      difference: 0.8,
      trait: '先建立行动顺序',
      questionId: 'question-4',
      questionPrompt: '资源同时刷新时，你先做什么？',
      answerLabel: '先明确优先级。',
      explanation: 'internal only',
    },
  ] as const;

  return {
    schemaVersion: 1,
    characterProfile: {
      characterId: 'diaochan',
      displayName: '貂蝉',
      keywords: ['时机', '灵动'],
      traits: ['时机', '观察'],
    },
    preference: 'preferFemale',
    selectedPrimaryCharacterId: 'diaochan',
    selectedRawRank: 2,
    preferenceDiagnostics: ['internal preference diagnostics'],
    rawTopMatches: [
      { characterId: 'luna', distance: 0.437, similarity: 84.2 },
      { characterId: 'diaochan', distance: 0.41, similarity: 83.7 },
    ],
    matchEvidence: evidence,
    contrastEvidence: [evidence[1], evidence[0]],
    vectorComparison: evidence.map((item) => ({
      dimensionId: item.dimensionId,
      label: item.label,
      userValue: item.userValue,
      characterValue: item.characterValue,
    })),
    relatedCharacters: ['张飞', '露娜', '小乔', '孙尚香'].map((displayName, index) => ({
      characterId: `related-${index}`,
      displayName,
      identityLine: '内部人物定位',
      similarity: 81.6 - index,
      portraitAsset: `/assets/characters/related-${index}.webp`,
      keywords: index === 0 ? ['时机'] : ['行动'],
    })),
  } as unknown as ResultExperienceSnapshot;
}

function visibleProjectionText(projection: ReturnType<typeof buildResultExperienceProjection>) {
  return [
    ...projection.why.flatMap((item) => [
      item.title,
      item.explanation,
      item.questionPrompt,
      item.answerLabel,
      item.answerTendency,
    ]),
    ...projection.differences.flatMap((item) => [item.title, item.explanation]),
    ...projection.tendencies.flatMap((item) => [item.label, item.tendency]),
    ...projection.relatedCharacters.flatMap((item) => [
      item.displayName,
      `${item.similarity}%`,
      item.reason,
    ]),
  ].join('\n');
}

describe('Gate 8 F2 result experience projection', () => {
  it('rounds similarity for display without changing stored precision', () => {
    const stored = 84.2;
    expect(roundResultSimilarity(stored)).toBe(84);
    expect(stored).toBe(84.2);
  });

  it('limits the main explanation and removes raw engineering values from visible copy', () => {
    const projection = buildResultExperienceProjection(experienceFixture());
    const visible = visibleProjectionText(projection);

    expect(projection.why).toHaveLength(3);
    expect(projection.differences).toHaveLength(3);
    expect(projection.relatedCharacters).toHaveLength(3);
    expect(projection.why[0]).toMatchObject({
      questionPrompt: '第一波兵线转到，队友发来河道有人的信号，你怎么做？',
      answerLabel: '在能同时看见兵线与入口的位置停留。',
    });
    for (const forbidden of [
      '43.7',
      '41.0',
      '2.7',
      '38.7',
      '67.0',
      '0.0',
      'distance',
      'vector',
      '差值',
      '维度距离',
      '结果向量',
    ]) {
      expect(visible).not.toContain(forbidden);
    }
  });

  it('projects real answer evidence without mutating the frozen result payload', () => {
    const experience = experienceFixture();
    const before = JSON.stringify(experience);
    const projection = buildResultExperienceProjection(experience);

    expect(projection.why[0].answerTendency).toContain('这道选择更靠近');
    expect(experience.selectedPrimaryCharacterId).toBe('diaochan');
    expect(JSON.stringify(experience)).toBe(before);
  });

  it('explains the current Poseidon axes as three distinct human choices', () => {
    const fixture = experienceFixture();
    const seed = fixture.matchEvidence[0]!;
    const evidence = (
      dimensionId: string,
      label: string,
      userValue: number,
      characterValue: number,
      trait: string,
    ) => ({
      ...seed,
      dimensionId,
      label,
      userValue,
      characterValue,
      difference: userValue - characterValue,
      trait,
    });
    const projection = buildResultExperienceProjection({
      ...fixture,
      characterProfile: { ...fixture.characterProfile, displayName: '波塞冬' },
      matchEvidence: [
        evidence('homeVsGlory', '家园与荣耀', 76, 73, '更重视荣耀'),
        evidence('structure', '行动秩序', 25, 29, '更重视灵活'),
        evidence('principle', '原则弹性', 36, 41, '更重视变通'),
      ],
      contrastEvidence: [
        evidence('dominance', '主导倾向', 55, 81, '主动组织局面'),
        evidence('socialEnergy', '社交动能', 42, 67, '独立蓄能'),
      ],
      vectorComparison: [
        { dimensionId: 'dominance', label: '主导倾向', userValue: 55, characterValue: 81 },
        { dimensionId: 'socialEnergy', label: '社交动能', userValue: 42, characterValue: 67 },
        {
          dimensionId: 'desireVsResponsibility',
          label: '欲望与责任',
          userValue: 12,
          characterValue: 44,
        },
      ],
    } as ResultExperienceSnapshot);

    expect(projection.why.map((item) => item.title)).toEqual([
      '你很难对荣誉和输赢完全无所谓',
      '计划可以有，但你会给临场变化留位置',
      '规则重要，但你不会不看情况地死守',
    ]);
    expect(new Set(projection.why.map((item) => item.explanation)).size).toBe(3);
    expect(projection.differences.map((item) => item.title)).toEqual([
      '你会主动掌控，但不一定急着把力度推满',
      '你更习惯先自己把状态攒起来',
      '你比波塞冬更愿意先听见自己的欲望',
    ]);
    expect(projection.differences[2]?.explanation).toBe(
      '你和波塞冬的方向都靠近「承认自己的欲望」，但你还为自己的真实感受多留了一点位置。当自己的欲望和需要承担的责任撞在一起时，你会更早让这份感受进入决定。',
    );
    expect(new Set(projection.differences.map((item) => item.title)).size).toBe(3);

    const mainCopy = [
      ...projection.why.flatMap((item) => [item.title, item.explanation]),
      ...projection.differences.flatMap((item) => [item.title, item.explanation]),
    ].join('\n');
    for (const forbidden of [
      '你在这次回答里表现出',
      '面对需要在',
      '这与波塞冬处理局面的方式很接近',
      '相似倾向里，你仍保留自己的节奏',
      '这只是处理情境的方式不同，不代表谁更好',
      '行动秩序',
      '原则弹性',
      '社交动能',
      '家园与荣耀',
    ]) {
      expect(mainCopy).not.toContain(forbidden);
    }
  });

  it('resolves plain local dimension ids to their published endpoint meaning', () => {
    expect(dimensionTendencyFor('homeVsGlory', 76)).toBe('追求更远处的荣耀');
    expect(dimensionChoiceContextFor('homeVsGlory')).toBe(
      '当守住身边的人与追求更远处的荣耀不能两全时',
    );
    expect(dimensionBehaviorTitleFor('structure', 25)).toBe(
      '计划可以有，但你会给临场变化留位置',
    );
  });

  it('does not repeat a lead-in already carried by a published endpoint phrase', () => {
    const fixture = experienceFixture();
    const decisionEvidence = {
      ...fixture.matchEvidence[2]!,
      dimensionId: 'decisionWarmth',
      label: '决策温度',
      userValue: 28,
      characterValue: 36,
    };
    const projection = buildResultExperienceProjection({
      ...fixture,
      matchEvidence: [fixture.matchEvidence[0]!, fixture.matchEvidence[1]!, decisionEvidence],
    });

    expect(projection.why[2]?.explanation).toContain(
      '更像是在说：「先做理性权衡」',
    );
    expect(projection.why[2]?.explanation).not.toContain('先「先做理性权衡」');
  });

  it('projects technical source notes into product language without changing the source', () => {
    const sourceNote = '人格与战术向量为编辑映射，不展示原始排名、RMS 距离、阈值或权重。';
    const visible = productizeResultSourceNote(sourceNote);

    expect(visible).toBe(
      '人物特点与行动倾向为编辑映射，不展示初始匹配顺序、倾向差异、判断边界或影响程度。',
    );
    expect(sourceNote).toContain('人格与战术向量');
  });

  it('removes pre-test presentation preference and forces canonical selection input', () => {
    const intro = source('apps/client/app/_components/test/test-screens.tsx');
    const prototype = source('apps/client/app/prototype.tsx');
    const startRoute = source('apps/client/app/api/attempt/start/route.ts');

    expect(intro).not.toMatch(/结果人物偏好|更希望看到男性人物|更希望看到女性人物/);
    expect(prototype).not.toMatch(/onGenderPreference=|preferenceLocked=|genderPreference=/);
    expect(startRoute).toContain("const resultPreference = 'unrestricted' as const;");
    expect(startRoute.match(/genderPreference: resultPreference/g)).toHaveLength(2);
    expect(startRoute).not.toContain('genderPreference: preference.data');
  });

  it('keeps ordinary result and historical-result pages free of internal report language', () => {
    const details = source('apps/client/app/_components/result/character-result-details.tsx');
    const historical = source('apps/client/app/_components/growth/historical-result-screen.tsx');
    const result = source('apps/client/app/_components/result/result-screens.tsx');

    expect(details).not.toMatch(/\.toFixed\(|rawTopMatches|preferenceDiagnostics|selectedRawRank/);
    expect(historical).not.toMatch(
      /view\.modelVersion|view\.resultTemplateVersion|view\.publicationId/,
    );
    expect(historical).not.toContain('view.result.threeReasons');
    expect(result).toContain('保存到我的档案');
    expect(details).toContain('查看更详细的分析依据');
  });

  it('uses one result action implementation and routes the product UI through the account journey', () => {
    const result = source('apps/client/app/_components/result/result-screens.tsx');
    const runtime = source('apps/client/app/_lib/use-published-guest-attempt.ts');
    const prototype = source('apps/client/app/prototype.tsx');

    expect(result.match(/function ResultActions\(/g)).toHaveLength(1);
    expect(result).not.toMatch(/claiming|claimError/);
    expect(prototype).toContain('beginAccountSaveJourney();');
    expect(prototype).toContain("navigate('/account/register');");
    expect(prototype).not.toContain('quiz.saveToMystery');
    // The legacy runtime helper stays byte-frozen for this Gate; the production UI no longer calls it.
    expect(runtime).toContain('const saveToMystery = useCallback');
  });

  it('explains empty timeline state and retake preservation in ordinary language', () => {
    const timeline = source('apps/client/app/_components/growth/timeline-panel.tsx');

    expect(timeline).toContain('时间线还没有记录');
    expect(timeline).toContain('再次测试也不会覆盖旧记录');
    expect(timeline).toContain("onNavigate('/worlds')");
    expect(timeline).not.toContain('不会倒填不存在的过去');
    expect(timeline).not.toContain('达到阈值');
  });

  it('keeps stage-profile numbers and non-priority retake changes behind clear disclosures', () => {
    const profile = source('apps/client/app/_components/growth/profile-panel.tsx');
    const evolution = source('apps/client/app/_components/growth/result-evolution-panel.tsx');
    const details = source('apps/client/app/_components/result/character-result-details.tsx');

    expect(profile).toContain('目前最明显的几条线索');
    expect(profile).toContain('现在证据还不多');
    expect(profile).toContain('项详细倾向');
    expect(profile).toContain('<details className="gate8-profile-details">');
    expect(evolution).toContain('最值得注意的 {priorityRetakeChanges.length} 项变化');
    expect(evolution).toContain('查看全部变化');
    expect(evolution).toContain('<details className="gate8-long-term-impact">');
    expect(evolution).not.toContain('比上一次变化更明显');
    expect(details).toContain('看看哪些选择形成了这个判断');
  });
});
