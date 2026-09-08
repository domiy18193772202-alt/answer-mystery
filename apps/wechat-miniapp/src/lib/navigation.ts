import Taro from '@tarojs/taro';

export function worldPath(slug: string): string {
  return `/pages/world/index?slug=${encodeURIComponent(slug)}`;
}

export function testPath(testSlug: string, retake = false): string {
  return `/pages/test/index?slug=${encodeURIComponent(testSlug)}${retake ? '&retake=1' : ''}`;
}

export function resultPath(attemptId: string): string {
  return `/pages/result/index?attemptId=${encodeURIComponent(attemptId)}`;
}

export async function goHome(): Promise<void> {
  await Taro.switchTab({ url: '/pages/home/index' });
}

export async function goMine(): Promise<void> {
  await Taro.switchTab({ url: '/pages/mine/index' });
}
