import { defineConfig, type UserConfigExport } from '@tarojs/cli';
import path from 'node:path';
import TsconfigPathsPlugin from 'tsconfig-paths-webpack-plugin';
import { NormalModuleReplacementPlugin } from 'webpack';
import devConfig from './dev';
import prodConfig from './prod';

const requestedEnvironment = process.env.ANSWER_MYSTERY_MINIAPP_ENV ?? 'LOCAL_REVIEW';
if (
  !['LOCAL_REVIEW', 'WECHAT_DEV', 'STAGING_FUTURE', 'PRODUCTION_FUTURE'].includes(
    requestedEnvironment,
  )
) {
  throw new Error(
    'ANSWER_MYSTERY_MINIAPP_ENV must be LOCAL_REVIEW, WECHAT_DEV, STAGING_FUTURE, or PRODUCTION_FUTURE',
  );
}
const miniappEnvironment = requestedEnvironment as
  'LOCAL_REVIEW' | 'WECHAT_DEV' | 'STAGING_FUTURE' | 'PRODUCTION_FUTURE';
const apiBaseUrl = process.env.ANSWER_MYSTERY_API_BASE_URL ?? '';
const assetBaseUrl = process.env.ANSWER_MYSTERY_ASSET_BASE_URL ?? apiBaseUrl;
if (miniappEnvironment !== 'LOCAL_REVIEW' && !apiBaseUrl) {
  throw new Error('ANSWER_MYSTERY_API_BASE_URL is required outside LOCAL_REVIEW');
}
if (
  (miniappEnvironment === 'STAGING_FUTURE' || miniappEnvironment === 'PRODUCTION_FUTURE') &&
  !assetBaseUrl
) {
  throw new Error('ANSWER_MYSTERY_ASSET_BASE_URL is required in future release environments');
}

function assertConfiguredOrigin(label: string, value: string): void {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new Error(`${label} must be a valid HTTP(S) origin`);
  }
  if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
    throw new Error(`${label} must be an origin without path or credentials`);
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  const loopback = ['localhost', '127.0.0.1', '::1'].includes(hostname);
  if (miniappEnvironment === 'STAGING_FUTURE' || miniappEnvironment === 'PRODUCTION_FUTURE') {
    if (url.protocol !== 'https:' || loopback) {
      throw new Error(`${label} must use non-loopback HTTPS in future release environments`);
    }
    return;
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && loopback)) {
    throw new Error(`${label} must use HTTPS or a loopback HTTP origin in WECHAT_DEV`);
  }
}

if (miniappEnvironment !== 'LOCAL_REVIEW') {
  assertConfiguredOrigin('ANSWER_MYSTERY_API_BASE_URL', apiBaseUrl);
  assertConfiguredOrigin('ANSWER_MYSTERY_ASSET_BASE_URL', assetBaseUrl);
}
const explicitDebug =
  miniappEnvironment === 'LOCAL_REVIEW' &&
  process.env.ANSWER_MYSTERY_MINIAPP_EXPLICIT_DEBUG === 'YES';

export default defineConfig<'webpack5'>(async (merge) => {
  const outputRoot = process.env.TARO_ENV === 'h5' ? 'dist-h5' : 'dist';
  const baseConfig: UserConfigExport<'webpack5'> = {
    projectName: 'answer-mystery-wechat-miniapp',
    date: '2026-09-07',
    designWidth: 750,
    deviceRatio: { 320: 2.34375, 375: 2, 750: 1, 828: 1.81 / 2 },
    sourceRoot: 'src',
    outputRoot,
    framework: 'react',
    compiler: 'webpack5',
    cache: { enable: false },
    defineConstants: {
      __ANSWER_MYSTERY_MINIAPP_ENV__: JSON.stringify(miniappEnvironment),
      __ANSWER_MYSTERY_API_BASE_URL__: JSON.stringify(apiBaseUrl),
      __ANSWER_MYSTERY_ASSET_BASE_URL__: JSON.stringify(assetBaseUrl),
      __ANSWER_MYSTERY_EXPLICIT_DEBUG__: JSON.stringify(explicitDebug),
    },
    copy: {
      patterns:
        miniappEnvironment === 'LOCAL_REVIEW'
          ? [
              {
                from: path.resolve(__dirname, '../src/review-assets'),
                to: path.resolve(__dirname, `../${outputRoot}/assets`),
              },
            ]
          : [],
      options: {},
    },
    mini: {
      compile: {
        include: [
          path.resolve(__dirname, '../../../packages/domain/src'),
          path.resolve(__dirname, '../../../packages/presentation/src'),
          path.resolve(__dirname, '../../../packages/schemas/src'),
        ],
      },
      postcss: {
        pxtransform: { enable: true, config: {} },
        cssModules: {
          enable: false,
          config: {
            namingPattern: 'module',
            generateScopedName: '[name]__[local]___[hash:base64:5]',
          },
        },
      },
      webpackChain(chain) {
        chain.resolve.plugin('tsconfig-paths').use(TsconfigPathsPlugin);
        if (miniappEnvironment !== 'LOCAL_REVIEW') {
          chain
            .plugin('gate12-release-local-review-fixtures')
            .use(NormalModuleReplacementPlugin, [
              /local-review-fixtures\.generated$/,
              path.resolve(__dirname, '../src/generated/release-local-review-fixtures.ts'),
            ]);
        }
      },
    },
    h5: {
      compile: {
        include: [
          path.resolve(__dirname, '../../../packages/domain/src'),
          path.resolve(__dirname, '../../../packages/presentation/src'),
          path.resolve(__dirname, '../../../packages/schemas/src'),
        ],
      },
      publicPath: '/',
      staticDirectory: 'static',
      postcss: {
        autoprefixer: { enable: true, config: {} },
        cssModules: {
          enable: false,
          config: {
            namingPattern: 'module',
            generateScopedName: '[name]__[local]___[hash:base64:5]',
          },
        },
      },
      webpackChain(chain) {
        chain.resolve.plugin('tsconfig-paths').use(TsconfigPathsPlugin);
      },
    },
  };
  return merge({}, baseConfig, process.env.NODE_ENV === 'development' ? devConfig : prodConfig);
});
