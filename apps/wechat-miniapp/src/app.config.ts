export default defineAppConfig({
  pages: [
    'pages/home/index',
    'pages/mine/index',
    'pages/world/index',
    'pages/test/index',
    'pages/result/index',
  ],
  subPackages: [
    {
      root: 'package-profile',
      pages: ['pages/timeline/index', 'pages/profile/index', 'pages/account/index'],
    },
  ],
  window: {
    navigationBarBackgroundColor: '#11120f',
    navigationBarTextStyle: 'white',
    navigationBarTitleText: '答案秘境',
    backgroundColor: '#11120f',
    backgroundTextStyle: 'dark',
  },
  tabBar: {
    color: '#817d73',
    selectedColor: '#8f5a34',
    backgroundColor: '#f5f0e7',
    borderStyle: 'white',
    list: [
      { pagePath: 'pages/home/index', text: '首页' },
      { pagePath: 'pages/mine/index', text: '我的' },
    ],
  },
  networkTimeout: {
    request: 15000,
  },
  lazyCodeLoading: 'requiredComponents',
  sitemapLocation: 'sitemap.json',
});
