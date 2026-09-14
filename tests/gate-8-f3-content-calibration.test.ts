import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { GATE8_F3_KEYS, readGate8F3Calibration } from '../scripts/gate-8-f3/content-fixtures';
import { readGate7Pack } from '../scripts/gate-7/content-fixtures';

const globalDimensions = [
  'socialEnergy',
  'exploration',
  'decisionWarmth',
  'structure',
  'risk',
  'dominance',
  'principle',
  'stress',
] as const;

function stableJson(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableJson).join(',')}]`;
  return `{${Object.entries(value)
    .filter(([, item]) => item !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableJson(item)}`)
    .join(',')}}`;
}

function weight(
  option: { weights: readonly { dimensionId: string; weight: number }[] },
  id: string,
) {
  return option.weights.find((candidate) => candidate.dimensionId === id)?.weight ?? 0;
}

interface AuthoredQuestionSource {
  readonly testDirection: string;
  readonly primaryDimensions: readonly string[];
  readonly secondaryDimensions: readonly string[];
}

const authoredQuestions = new Map(
  await Promise.all(
    GATE8_F3_KEYS.map(async (key) => {
      const sourceModule = (await import(
        /* @vite-ignore */ new URL(`../scripts/gate-8-f3/questions-${key}.mjs`, import.meta.url)
          .href
      )) as { readonly default?: unknown };
      if (!Array.isArray(sourceModule.default))
        throw new Error(`Gate 8 F3 authored questions are missing for ${key}`);
      return [key, sourceModule.default as readonly AuthoredQuestionSource[]] as const;
    }),
  ),
);

const humanF1Expected = {
  'question.gate7.three-kingdoms.q01': {
    prompt: '一员猛将两次不听军令，现在正缺人。你还用不用？',
    context: '他两次都打赢了，也让别队差点接不上。下一仗明早就来。',
    options: {
      'question.gate7.three-kingdoms.q01.o1': '让他带一支机动队补最急的缺口，主阵和退路另有人守。',
      'question.gate7.three-kingdoms.q01.o2': '先停他的兵权，缺人也按军令换一名主将。',
      'question.gate7.three-kingdoms.q01.o3': '继续用，但派人跟完整场，先弄清他为什么总改令。',
      'question.gate7.three-kingdoms.q01.o4': '把他和受影响的将领叫来，当面谈清下一仗怎么配合。',
    },
  },
  'question.gate7.three-kingdoms.q18': {
    prompt: '天下还没安定，掌权后第一道边界只能先定一条。你定哪条？',
    context: '每条规矩会挡住一类失控，也会牺牲另一种效率；短期内不能同时实行。',
    options: {
      'question.gate7.three-kingdoms.q18.o1':
        '征粮最多取七成，哪怕前线少打一场，也要留够下一季种粮。',
      'question.gate7.three-kingdoms.q18.o2': '战机只留一夜时，前线主将可先改令，事后再受追问。',
      'question.gate7.three-kingdoms.q18.o3':
        '临时军令可以先下，但三日内必须公开复盘、明确谁担后果。',
      'question.gate7.three-kingdoms.q18.o4': '新设官职只准半年试任，到期按结果决定去留。',
    },
  },
  'question.gate7.journey-west.q03': {
    prompt: '没人监督的长路上，你会怎样安排每天的节奏？',
    context: '太随兴可能耽误行程，太固定也可能硬撑过头。',
    options: {
      'question.gate7.journey-west.q03.o1': '当天想多走就多走，想歇就歇，不另外定功课。',
      'question.gate7.journey-west.q03.o2': '固定起止和功课，除非身体撑不住才调整。',
    },
  },
  'question.gate7.journey-west.q08': {
    prompt: '少走三年路的条件，是替小庙守住一个谎。你换不换？',
    context: '捷径是真的；你不知道谎言最后会伤到谁，也不能先看到结果。',
    options: {
      'question.gate7.journey-west.q08.o1': '不换，不把看不见的代价留给路人。',
      'question.gate7.journey-west.q08.o2':
        '换。确认谎言不伤及性命后，我愿承担失信，省下三年赶路。',
      'question.gate7.journey-west.q08.o3': '提出多做一件苦差，换掉守谎的条件。',
      'question.gate7.journey-west.q08.o4': '让全队一起决定，因为省的是大家的路。',
    },
  },
  'question.gate7.journey-west.q11': {
    prompt: '所有人都已脱险，今晚三件收尾怎样排序？',
    context:
      '大家都在安全处；法器故障原因未明，路具和补给受损，也有人需要休整安排。三件都能留到天亮，但只能依次处理。',
    options: {
      'question.gate7.journey-west.q11.o1': '修好路具和补给，准备明早继续走。',
      'question.gate7.journey-west.q11.o2': '逐一确认同伴状态，安排今晚的休整。',
      'question.gate7.journey-west.q11.o3': '查清法器为何失效，记下下次的防法。',
    },
  },
  'question.gate7.greek-myth.q02': {
    prompt: '同样一年，你把力气投向哪一种成果？',
    context:
      '城外水渠能立刻改善生活，却没人知道是谁做的；公开竞赛若获胜，能换来资源和号召力，但水渠要晚一年。',
    options: {
      'question.gate7.greek-myth.q02.o1': '先参加竞赛，用赢得的名望和资源召集更多人做事。',
      'question.gate7.greek-myth.q02.o2': '先修水渠，接受少一次被看见和争取资源的机会。',
    },
  },
  'question.gate7.greek-myth.q04': {
    prompt: '赛前有人提议放宽沿用多年的参赛门槛，这一届要不要改？',
    context:
      '旧门槛让成绩能和往届比较，也已写进所有人的准备计划；放宽后会有新挑战者加入，但比赛要延期。',
    options: {
      'question.gate7.greek-myth.q04.o1': '现在公开改规，接受延期，让新门槛从这一届开始。',
      'question.gate7.greek-myth.q04.o2': '本届先增设试赛，收集结果后再决定下一届规则。',
      'question.gate7.greek-myth.q04.o3': '本届维持旧规，兑现既有准备和可比性，赛后再审门槛。',
      'question.gate7.greek-myth.q04.o4': '另办一场开放赛，旧赛场照常，不让两套承诺彼此拖延。',
    },
  },
  'question.gate7.greek-myth.q08': {
    prompt: '迷宫出口到了，手里的线还连着后面的伙伴。你剪不剪？',
    context: '剪断能更快出去；不剪就要停下来确认还有多少人在路上。',
    options: {
      'question.gate7.greek-myth.q08.o1': '收紧线，一段段回应后面的人。',
      'question.gate7.greek-myth.q08.o2': '固定好线再探出口，让归路不只靠自己。',
      'question.gate7.greek-myth.q08.o3':
        '剪线先出去，在出口组织接应；继续拖延可能让所有人更危险。',
      'question.gate7.greek-myth.q08.o4': '喊出出口位置，让每个人决定是否跟线走。',
    },
  },
  'question.gate7.greek-myth.q10': {
    prompt: '你救下的同伴后来选了一条你不赞同的路，你会介入到哪一步？',
    context:
      '这条选择可能牵连共同生活，他也曾请你在风险失控前提醒；你不能替他过日子，也不能假装没有承诺。',
    options: {
      'question.gate7.greek-myth.q10.o1': '先听完他的打算，承认帮助不等于替他决定。',
      'question.gate7.greek-myth.q10.o2': '按曾定的照看约定，要求他先暂停这一步，一起核清风险。',
      'question.gate7.greek-myth.q10.o3': '退出这件事，保留关系，但不继续承担后果。',
      'question.gate7.greek-myth.q10.o4': '只在共同后果上继续协商，不把分歧扩成对整段关系的否定。',
    },
  },
} as const;

describe('Gate 8 F3 six-world content calibration', () => {
  const bundle = readGate8F3Calibration();
  const questionById = (questionId: string) =>
    bundle.worlds
      .flatMap((world) => world.questions)
      .find((question) => question.id === questionId)!;
  const audit = {
    questionCount: bundle.worlds.reduce((total, world) => total + world.questions.length, 0),
    records: bundle.worlds.flatMap((world) => {
      const sources = authoredQuestions.get(world.key);
      const baseline = readGate7Pack(world.key);
      if (!sources || sources.length !== world.questions.length)
        throw new Error(`Gate 8 F3 authored question count is invalid for ${world.key}`);
      return world.questions.map((question, index) => {
        const source = sources[index];
        const dimensions = [...source.primaryDimensions, ...source.secondaryDimensions];
        const hasRange = (dimensionId: string) => {
          const values = question.options.map((option) => weight(option, dimensionId));
          return Math.min(...values) < Math.max(...values);
        };
        const promptChars = [...question.prompt].length;
        const contextChars = [...question.context].length;
        const optionChars = question.options.map((option) => [...option.label].length);
        const maximumOptionChars = Math.max(...optionChars);
        const totalVisibleChars =
          promptChars + contextChars + optionChars.reduce((sum, count) => sum + count, 0);
        return {
          world: world.key,
          questionId: question.id,
          testDirection: source.testDirection,
          primaryDimensions: source.primaryDimensions,
          secondaryDimensions: source.secondaryDimensions,
          extremeLowAvailable: source.primaryDimensions.every(hasRange),
          extremeHighAvailable: source.primaryDimensions.every(hasRange),
          plainShort: promptChars <= 35 && contextChars <= 70 && maximumOptionChars <= 32,
          lowMobileLengthRisk: totalVisibleChars <= 170 && maximumOptionChars <= 32,
          distinctChoices:
            new Set(question.options.map((option) => option.label)).size ===
            question.options.length,
          rewritten: baseline.questions[index].prompt !== question.prompt,
          oldPrompt: baseline.questions[index].prompt,
          newPrompt: question.prompt,
          newOptions: question.options.map((option) => option.label),
          dimensions,
        };
      });
    }),
  };

  it('has a reproducible bundle hash and exactly 100 rewritten questions', () => {
    const { contentHash, ...withoutHash } = bundle;
    expect(contentHash).toBe(
      `sha256:${createHash('sha256').update(stableJson(withoutHash)).digest('hex')}`,
    );
    expect(bundle.worlds.map((world) => world.key)).toEqual(GATE8_F3_KEYS);
    expect(bundle.worlds.map((world) => world.questions.length)).toEqual([18, 15, 16, 16, 20, 15]);
    expect(bundle.worlds.reduce((total, world) => total + world.questions.length, 0)).toBe(100);
    expect(
      bundle.worlds.reduce(
        (total, world) =>
          total + world.questions.reduce((sum, question) => sum + question.options.length, 0),
        0,
      ),
    ).toBe(325);
    expect(audit.questionCount).toBe(100);
    expect(audit.records).toHaveLength(100);
    expect(audit.records.every((record) => record.rewritten)).toBe(true);
  });

  it('retains the published identity graph and scoring weights while changing presentation content', () => {
    for (const key of GATE8_F3_KEYS) {
      const baseline = readGate7Pack(key);
      const calibrated = bundle.worlds.find((world) => world.key === key)!;
      expect(calibrated.testId).toBe(baseline.test.id);
      expect(calibrated.worldId).toBe(baseline.world.id);
      expect(calibrated.expectedContentVersion).toBe(baseline.test.experience?.contentVersion);
      expect(calibrated.nextContentVersion).toBe(`gate8.f3.${key}.v1`);
      expect(calibrated.questions.map((question) => question.id)).toEqual(
        baseline.questions.map((question) => question.id),
      );
      for (const [index, question] of calibrated.questions.entries()) {
        const before = baseline.questions[index];
        expect(question.options.map((option) => option.id)).toEqual(
          before.options.map((option) => option.id),
        );
        const signature = (options: typeof question.options) =>
          options
            .map((option) =>
              option.weights
                .map(({ dimensionId, weight: value }) => `${dimensionId}:${value}`)
                .sort()
                .join(','),
            )
            .sort();
        expect(signature(question.options)).toEqual(signature(before.options));
      }
      expect('characters' in calibrated).toBe(false);
    }
  });

  it('locks the exact nine HUMAN F1 rewrites to their stable Question and Option IDs', () => {
    expect(Object.keys(humanF1Expected)).toEqual([
      'question.gate7.three-kingdoms.q01',
      'question.gate7.three-kingdoms.q18',
      'question.gate7.journey-west.q03',
      'question.gate7.journey-west.q08',
      'question.gate7.journey-west.q11',
      'question.gate7.greek-myth.q02',
      'question.gate7.greek-myth.q04',
      'question.gate7.greek-myth.q08',
      'question.gate7.greek-myth.q10',
    ]);
    for (const [questionId, expected] of Object.entries(humanF1Expected)) {
      const question = questionById(questionId);
      expect(question).toBeDefined();
      expect({ prompt: question.prompt, context: question.context }).toEqual({
        prompt: expected.prompt,
        context: expected.context,
      });
      expect(
        Object.fromEntries(question.options.map((option) => [option.id, option.label])),
      ).toEqual(expected.options);
    }
    const journeyQ03 = questionById('question.gate7.journey-west.q03');
    expect(
      (journeyQ03.presentation as { slider?: { lowLabel: string; highLabel: string } }).slider,
    ).toMatchObject({
      lowLabel: '跟着当下',
      highLabel: '固定日课',
    });
  });

  it('detects when a claimed visible A/B opposition collapses into one semantic pole', () => {
    const fixtures = [
      ['question.gate7.journey-west.q03', /想歇就歇/u, /固定起止/u],
      ['question.gate7.journey-west.q08', /^不换/u, /^换。/u],
      ['question.gate7.greek-myth.q02', /^先修水渠/u, /^先参加竞赛/u],
      ['question.gate7.greek-myth.q04', /维持旧规/u, /公开改规|开放赛/u],
      ['question.gate7.greek-myth.q08', /收紧线|固定好线/u, /^剪线/u],
      ['question.gate7.greek-myth.q10', /不等于替他决定/u, /要求他先暂停/u],
    ] as const;
    for (const [questionId, firstPole, secondPole] of fixtures) {
      const labels = questionById(questionId).options.map((option) => option.label);
      expect(
        labels.some((label) => firstPole.test(label)),
        `${questionId}: first pole`,
      ).toBe(true);
      expect(
        labels.some((label) => secondPole.test(label)),
        `${questionId}: second pole`,
      ).toBe(true);
      expect(
        labels.some((label) => firstPole.test(label) && secondPole.test(label)),
        `${questionId}: poles must be distinct options`,
      ).toBe(false);
    }
  });

  it('keeps the nine HUMAN F1 visible meanings aligned with their frozen effect vectors', () => {
    const option = (questionId: string, optionId: string) =>
      questionById(questionId).options.find((candidate) => candidate.id === optionId)!;
    const local = (world: string, dimension: string) => `dimension.gate7.${world}.${dimension}`;

    const threeKingdomsQ01 = questionById('question.gate7.three-kingdoms.q01');
    expect(
      threeKingdomsQ01.options.some((candidate) => candidate.label.includes('只管最能打')),
    ).toBe(false);
    expect(
      weight(
        option('question.gate7.three-kingdoms.q01', 'question.gate7.three-kingdoms.q01.o1'),
        local('three-kingdoms', 'strategyVsForce'),
      ),
    ).toBe(-15);

    expect(
      weight(
        option('question.gate7.three-kingdoms.q18', 'question.gate7.three-kingdoms.q18.o3'),
        'principle',
      ),
    ).toBe(40);
    expect(
      weight(
        option('question.gate7.three-kingdoms.q18', 'question.gate7.three-kingdoms.q18.o4'),
        'principle',
      ),
    ).toBe(-15);

    const journeyLow = option(
      'question.gate7.journey-west.q03',
      'question.gate7.journey-west.q03.o1',
    );
    const journeyHigh = option(
      'question.gate7.journey-west.q03',
      'question.gate7.journey-west.q03.o2',
    );
    expect(weight(journeyLow, 'structure')).toBe(-45);
    expect(weight(journeyLow, local('journey-west', 'desireVsDiscipline'))).toBe(-45);
    expect(weight(journeyHigh, 'structure')).toBe(45);
    expect(weight(journeyHigh, local('journey-west', 'desireVsDiscipline'))).toBe(45);
    expect(
      weight(
        option('question.gate7.journey-west.q08', 'question.gate7.journey-west.q08.o2'),
        'principle',
      ),
    ).toBe(-20);
    expect(questionById('question.gate7.journey-west.q11').context).toContain('大家都在安全处');

    expect(
      weight(
        option('question.gate7.greek-myth.q02', 'question.gate7.greek-myth.q02.o1'),
        local('greek-myth', 'homeVsGlory'),
      ),
    ).toBe(40);
    expect(
      weight(
        option('question.gate7.greek-myth.q02', 'question.gate7.greek-myth.q02.o2'),
        local('greek-myth', 'homeVsGlory'),
      ),
    ).toBe(-40);

    const greekQ04 = questionById('question.gate7.greek-myth.q04');
    const maintainRule = option(
      'question.gate7.greek-myth.q04',
      'question.gate7.greek-myth.q04.o3',
    );
    expect(weight(maintainRule, local('greek-myth', 'fateVsRebellion'))).toBe(
      Math.min(
        ...greekQ04.options.map((candidate) =>
          weight(candidate, local('greek-myth', 'fateVsRebellion')),
        ),
      ),
    );
    const cutLine = option('question.gate7.greek-myth.q08', 'question.gate7.greek-myth.q08.o3');
    expect(weight(cutLine, 'dominance')).toBe(25);
    expect(weight(cutLine, 'risk')).toBe(20);

    const autonomous = option('question.gate7.greek-myth.q10', 'question.gate7.greek-myth.q10.o1');
    const intervene = option('question.gate7.greek-myth.q10', 'question.gate7.greek-myth.q10.o2');
    expect(weight(intervene, 'dominance')).toBeGreaterThan(weight(autonomous, 'dominance'));
    expect(weight(intervene, local('greek-myth', 'desireVsResponsibility'))).toBe(25);
  });

  it('provides real low and high anchors for every audited primary dimension', () => {
    expect(audit.records.every((record) => record.extremeLowAvailable)).toBe(true);
    expect(audit.records.every((record) => record.extremeHighAvailable)).toBe(true);
    expect(
      audit.records.every(
        (record) =>
          record.primaryDimensions.length > 0 &&
          record.dimensions.every((dimension) =>
            globalDimensions.includes(dimension as (typeof globalDimensions)[number]),
          ),
      ),
    ).toBe(true);
    expect(audit.records.every((record) => record.distinctChoices)).toBe(true);
  });

  it('measures all eight frozen dimensions repeatedly in every world', () => {
    for (const world of bundle.worlds) {
      expect(Object.keys(world.dimensionCoverage).sort()).toEqual([...globalDimensions].sort());
      expect(Object.values(world.dimensionCoverage).every((count) => count >= 5)).toBe(true);
      for (const dimensionId of globalDimensions) {
        const measuring = world.questions.filter((question) => {
          const values = question.options.map((option) => weight(option, dimensionId));
          return Math.max(...values) > Math.min(...values);
        });
        expect(measuring.length).toBe(world.dimensionCoverage[dimensionId]);
        const lowPositions = new Set<number>();
        const highPositions = new Set<number>();
        for (const question of measuring) {
          const values = question.options.map((option) => weight(option, dimensionId));
          const minimum = Math.min(...values);
          const maximum = Math.max(...values);
          values.forEach((value, index) => {
            if (value === minimum) lowPositions.add(index + 1);
            if (value === maximum) highPositions.add(index + 1);
          });
        }
        expect(lowPositions.size).toBeGreaterThanOrEqual(2);
        expect(highPositions.size).toBeGreaterThanOrEqual(2);
      }
    }
  });

  it('keeps every frozen local dimension discriminating and every option non-zero signal', () => {
    for (const key of GATE8_F3_KEYS) {
      const baseline = readGate7Pack(key);
      const calibrated = bundle.worlds.find((world) => world.key === key)!;
      for (const dimension of baseline.localDimensions) {
        const measuring = calibrated.questions.filter((question) => {
          const values = question.options.map((option) => weight(option, dimension.id));
          return Math.max(...values) > Math.min(...values);
        });
        expect(measuring.length, `${key}:${dimension.id}`).toBeGreaterThanOrEqual(5);
      }
      for (const question of calibrated.questions) {
        for (const option of question.options) {
          expect(option.weights.length, option.id).toBeGreaterThan(0);
          expect(
            option.weights.some(({ weight: value }) => Number.isFinite(value) && value !== 0),
            option.id,
          ).toBe(true);
        }
      }
    }
  });

  it('keeps language, option length, and mobile friction inside the authored review limits', () => {
    expect(audit.records.every((record) => record.plainShort)).toBe(true);
    expect(audit.records.every((record) => record.lowMobileLengthRisk)).toBe(true);
    const visibleText = bundle.worlds.flatMap((world) =>
      world.questions.flatMap((question) => [
        question.prompt,
        question.context,
        ...question.options.map((option) => option.label),
      ]),
    );
    const reportLanguage =
      /你更愿意|你会选择|此时你会|面对这种情况|资源配置|行动策略|路径选择|风险收益|确认信息|形成倾向|行为模式/u;
    const escapeOption = /^(其他|都可以|看情况|不知道)[。！]?$/u;
    expect(visibleText.some((text) => reportLanguage.test(text))).toBe(false);
    expect(
      audit.records.flatMap((record) => record.newOptions).some((text) => escapeOption.test(text)),
    ).toBe(false);
    expect(
      new Set(bundle.worlds.flatMap((world) => world.questions.map((question) => question.prompt)))
        .size,
    ).toBe(100);
  });

  it('keeps Honor of Kings free of version, hero, and professional-play knowledge', () => {
    const honor = bundle.worlds.find((world) => world.key === 'honor-of-kings')!;
    const text = honor.questions
      .flatMap((question) => [
        question.prompt,
        question.context,
        ...question.options.map((option) => option.label),
      ])
      .join('\n');
    expect(text).not.toMatch(/\bBP\b|patch|版本强势|英雄技能|装备数值|职业比赛|分路克制|打野路线/u);
  });

  it('matches the blueprint content-role portfolio instead of using one repeated question shape', () => {
    const expected = {
      'three-kingdoms': [6, 7, 3, 2],
      shanhai: [5, 6, 3, 1],
      'journey-west': [5, 6, 3, 2],
      'honor-of-kings': [5, 6, 3, 2],
      afterlight: [6, 8, 4, 2],
      'greek-myth': [5, 6, 3, 1],
    } as const;
    const roles = [
      'strong-opposition',
      'situational-tradeoff',
      'gray-conflict',
      'stability-cross-check',
    ];
    for (const [world, counts] of Object.entries(expected)) {
      const records = audit.records.filter((record) => record.world === world);
      expect(
        roles.map((role) => records.filter((record) => record.testDirection === role).length),
      ).toEqual(counts);
    }
  });
});
