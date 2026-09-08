import type { StageProfileResponse } from '@answer-mystery/schemas';

type Profile = NonNullable<StageProfileResponse['profile']>;

export const profileConfidenceLabel: Readonly<Record<Profile['profileConfidence'], string>> = {
  LOW_OBSERVATION: '刚开始认识你',
  GROWING: '画像正在丰富',
  MULTI_WORLD: '已看到不同情境中的你',
  ESTABLISHED: '一些倾向正在逐渐稳定',
};

export const changeLabel = {
  NO_MATERIAL_CHANGE: '变化很小',
  SMALL_CHANGE: '有一点变化',
  NOTABLE_CHANGE: '有较明显变化',
} as const;

export function displayDate(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '时间待确认';
  return `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`;
}
