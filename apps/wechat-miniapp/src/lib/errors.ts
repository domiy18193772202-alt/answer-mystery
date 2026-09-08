export type MiniappErrorKind =
  | 'offline'
  | 'catalog'
  | 'load'
  | 'save'
  | 'complete'
  | 'history'
  | 'profile'
  | 'identity'
  | 'share';

export class MiniappError extends Error {
  constructor(
    readonly kind: MiniappErrorKind,
    message: string,
    readonly retryable = true,
  ) {
    super(message);
    this.name = 'MiniappError';
  }
}

const fallbackMessages: Record<MiniappErrorKind, string> = {
  offline: '网络似乎没有连接。检查网络后再试一次。',
  catalog: '秘境暂时没有准备好。稍后再回来看看。',
  load: '这一页暂时没有读出来。请重新试一次。',
  save: '这道选择还没有保存。请重试后再继续。',
  complete: '结果暂时没有揭晓。你的作答仍在，请稍后重试。',
  history: '暂时没有读到你的探索记录。',
  profile: '阶段画像暂时没有读出来。',
  identity: '这次保存没有完成。你的本次结果不会因此消失。',
  share: '分享信息暂时不可用，你仍可以继续查看结果。',
};

export function userMessageFor(error: unknown, kind: MiniappErrorKind): string {
  return error instanceof MiniappError ? error.message : fallbackMessages[kind];
}
