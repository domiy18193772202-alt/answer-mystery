import { describe, expect, it } from 'vitest';
import { buildAnswerRecord } from '../apps/client/app/answer-record';

describe('Gate 1B F1 answer record integrity', () => {
  it('keeps case A selections B / D / A / C exact', () => {
    expect(buildAnswerRecord([1, 3, 0, 2])).toEqual([
      { code: 'B', title: '先稳住人心', description: '让所有人知道秩序仍然存在。' },
      { code: 'D', title: '独自承担决定', description: '不让争论继续消耗行动窗口。' },
      { code: 'A', title: '剩余资源', description: '先知道手里还握有什么。' },
      { code: 'C', title: '公开共同成果', description: '让所有参与者看见自己的位置。' },
    ]);
  });

  it('keeps case B selections A / C / D / B exact', () => {
    expect(buildAnswerRecord([0, 2, 3, 1])).toEqual([
      { code: 'A', title: '先确认情报', description: '把未知变少，再安排下一步。' },
      { code: 'C', title: '选择可逆方案', description: '先走一步，再根据反馈修正。' },
      { code: 'D', title: '长期代价', description: '不让一次应急破坏更远的布局。' },
      { code: 'B', title: '为下一阶段留人', description: '胜利之后仍需要有人维持秩序。' },
    ]);
  });
});
