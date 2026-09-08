/// <reference types="@tarojs/taro" />

declare const __ANSWER_MYSTERY_MINIAPP_ENV__:
  'LOCAL_REVIEW' | 'WECHAT_DEV' | 'STAGING_FUTURE' | 'PRODUCTION_FUTURE';
declare const __ANSWER_MYSTERY_API_BASE_URL__: string;
declare const __ANSWER_MYSTERY_ASSET_BASE_URL__: string;
declare const __ANSWER_MYSTERY_EXPLICIT_DEBUG__: boolean;

declare module '*.css';
declare module '*.png';
declare module '*.jpg';
declare module '*.jpeg';
declare module '*.webp';

declare namespace NodeJS {
  interface ProcessEnv {
    readonly NODE_ENV: 'development' | 'production';
    readonly TARO_ENV: 'weapp' | 'h5';
    readonly ANSWER_MYSTERY_MINIAPP_ENV?: string;
    readonly ANSWER_MYSTERY_API_BASE_URL?: string;
    readonly ANSWER_MYSTERY_MINIAPP_EXPLICIT_DEBUG?: string;
  }
}
