export type Question = {
  eyebrow: string;
  title: string;
  context: string;
  choices: Array<{ code: string; title: string; description: string }>;
};

export const QUESTIONS: Question[] = [
  {
    eyebrow: '城外 · 天色将明',
    title: '主公问你：\n此刻最该先做什么？',
    context: '军情并不完整，城内也有人等待你的判断。',
    choices: [
      { code: 'A', title: '先确认情报', description: '把未知变少，再安排下一步。' },
      { code: 'B', title: '先稳住人心', description: '让所有人知道秩序仍然存在。' },
      { code: 'C', title: '立刻抢占先机', description: '不等局势明朗，主动改变节奏。' },
      { code: 'D', title: '保留退路', description: '为最坏的情况留下资源与空间。' },
    ],
  },
  {
    eyebrow: '议事厅 · 众说纷纭',
    title: '两种判断都合理，\n你会如何推进？',
    context: '时间有限，而每种选择都会让一部分人失望。',
    choices: [
      { code: 'A', title: '重新界定目标', description: '先确认真正必须守住的结果。' },
      { code: 'B', title: '让关键人物表态', description: '把隐藏的分歧带到桌面上。' },
      { code: 'C', title: '选择可逆方案', description: '先走一步，再根据反馈修正。' },
      { code: 'D', title: '独自承担决定', description: '不让争论继续消耗行动窗口。' },
    ],
  },
  {
    eyebrow: '长夜 · 粮道受阻',
    title: '计划被意外打断，\n你最先重新计算什么？',
    context: '原本稳妥的路径已经失效，但局面还没有完全失控。',
    choices: [
      { code: 'A', title: '剩余资源', description: '先知道手里还握有什么。' },
      { code: 'B', title: '人心变化', description: '判断谁仍会与你站在一起。' },
      { code: 'C', title: '对手意图', description: '从意外里寻找对方真正的目标。' },
      { code: 'D', title: '长期代价', description: '不让一次应急破坏更远的布局。' },
    ],
  },
  {
    eyebrow: '城门 · 风向已变',
    title: '终于出现胜机，\n你会如何收束这场局？',
    context: '所有人都在等待最后一步，但胜利仍可能带来新的失衡。',
    choices: [
      { code: 'A', title: '迅速结束战局', description: '不给对手重新组织的时间。' },
      { code: 'B', title: '为下一阶段留人', description: '胜利之后仍需要有人维持秩序。' },
      { code: 'C', title: '公开共同成果', description: '让所有参与者看见自己的位置。' },
      { code: 'D', title: '暂缓最后一击', description: '确认眼前胜机没有隐藏代价。' },
    ],
  },
];

export function buildAnswerRecord(answers: Array<number | null>) {
  return QUESTIONS.map((question, index) => {
    const answerIndex = answers[index];
    const choice =
      answerIndex === null || answerIndex === undefined ? null : question.choices[answerIndex];

    return {
      code: choice?.code ?? '—',
      title: choice?.title ?? '未作答',
      description: choice?.description ?? '这道题没有留下选择。',
    };
  });
}
