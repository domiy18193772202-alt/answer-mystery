import type { MiniappApiClient, MiniappEnvironment } from '../../contracts';
import { taroStorage } from '../storage';
import { HttpMiniappApiClient } from './http-client';
import { LocalReviewApiClient } from './local-review';

export const miniappEnvironment: MiniappEnvironment = __ANSWER_MYSTERY_MINIAPP_ENV__;

let singleton: MiniappApiClient | undefined;

export function getMiniappApi(): MiniappApiClient {
  singleton ??=
    miniappEnvironment === 'LOCAL_REVIEW'
      ? new LocalReviewApiClient(taroStorage)
      : new HttpMiniappApiClient(
          miniappEnvironment,
          __ANSWER_MYSTERY_API_BASE_URL__,
          taroStorage,
          __ANSWER_MYSTERY_ASSET_BASE_URL__,
        );
  return singleton;
}
