import Taro from '@tarojs/taro';
import type { MiniappApiClient, MiniappEnvironment } from '../../contracts';
import { MiniappError } from '../../lib/errors';

export interface IdentityStatus {
  readonly kind: 'GUEST' | 'LOCAL_REVIEW' | 'WECHAT';
  readonly canSaveAcrossDevices: boolean;
  readonly label: string;
}

export interface IdentityAdapter {
  getStatus(): Promise<IdentityStatus>;
  saveGuestHistory(): Promise<{
    readonly saved: boolean;
    readonly claimedAttemptCount: number;
    readonly message: string;
  }>;
}

export class GuestIdentityAdapter implements IdentityAdapter {
  async getStatus(): Promise<IdentityStatus> {
    return { kind: 'GUEST', canSaveAcrossDevices: false, label: '访客探索' };
  }

  async saveGuestHistory() {
    return {
      saved: false,
      claimedAttemptCount: 0,
      message: '你可以继续以访客身份探索；保存到账号不是开始测试的前置条件。',
    };
  }
}

export class LocalReviewIdentityAdapter implements IdentityAdapter {
  constructor(private readonly api: MiniappApiClient) {}

  async getStatus(): Promise<IdentityStatus> {
    const status = await this.api.getAccountStatus();
    return { kind: 'LOCAL_REVIEW', canSaveAcrossDevices: false, label: status.label };
  }

  async saveGuestHistory() {
    const receipt = await this.api.saveGuestHistory();
    return {
      ...receipt,
      message: receipt.saved
        ? `已在本机保留 ${receipt.claimedAttemptCount} 次探索。清除小程序数据后，本地记录会消失。`
        : '本机保存没有完成，请稍后重试。',
    };
  }
}

export class WeChatIdentityAdapter implements IdentityAdapter {
  constructor(private readonly api: MiniappApiClient) {}

  async getStatus(): Promise<IdentityStatus> {
    const status = await this.api.getAccountStatus();
    return {
      kind: status.connected ? 'WECHAT' : 'GUEST',
      canSaveAcrossDevices: status.connected,
      label: status.label,
    };
  }

  async saveGuestHistory() {
    let login: Taro.login.SuccessCallbackResult;
    try {
      login = await Taro.login();
    } catch {
      throw new MiniappError('identity', '微信登录没有完成，本次结果仍保留在当前访客记录中。');
    }
    if (!login.code) {
      throw new MiniappError('identity', '微信登录没有返回可用凭据，本次结果仍保留。');
    }
    const exchange = await this.api.exchangeWeChatCode(login.code);
    if (exchange.state !== 'AUTHENTICATED') {
      return {
        saved: false,
        claimedAttemptCount: 0,
        message: '真实微信登录尚未配置；当前 Gate 仍可完成本地审查。',
      };
    }
    return {
      saved: true,
      claimedAttemptCount: exchange.claimedAttemptCount,
      message: `已连续保留 ${exchange.claimedAttemptCount} 次访客探索。`,
    };
  }
}

export function createIdentityAdapter(
  environment: MiniappEnvironment,
  api: MiniappApiClient,
): IdentityAdapter {
  return environment === 'LOCAL_REVIEW'
    ? new LocalReviewIdentityAdapter(api)
    : new WeChatIdentityAdapter(api);
}
