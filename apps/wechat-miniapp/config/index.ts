import { defineConfig, type UserConfigExport } from '@tarojs/cli';
import path from 'node:path';
import TsconfigPathsPlugin from 'tsconfig-paths-webpack-plugin';
import devConfig from './dev';
import prodConfig from './prod';

const requestedEnvironment = process.env.ANSWER_MYSTERY_MINIAPP_ENV ?? 'LOCAL_REVIEW';
const miniappEnvironment = ['LOCAL_REVIEW', 'WECHAT_DEV', 'PRODUCTION_FUTURE'].includes(
  requestedEnvironment,
)
  ? requestedEnvironment
  : 'LOCAL_REVIEW';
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
      __ANSWER_MYSTERY_API_BASE_URL__: JSON.stringify(
        process.env.ANSWER_MYSTERY_API_BASE_URL ?? '',
      ),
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
