import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import path from 'node:path';

const root = path.resolve(process.cwd(), 'apps/wechat-miniapp/dist');
const projectConfigPath = path.resolve(process.cwd(), 'apps/wechat-miniapp/project.config.json');
if (!existsSync(path.join(root, 'app.json'))) {
  throw new Error('WeChat output is missing. Run the Gate 9 build first.');
}

const projectConfig = JSON.parse(readFileSync(projectConfigPath, 'utf8'));
const appConfig = JSON.parse(readFileSync(path.join(root, 'app.json'), 'utf8'));
const tabs = appConfig.tabBar?.list ?? [];
const pageRoots = [
  ...(appConfig.pages ?? []),
  ...(appConfig.subPackages ?? []).flatMap((subpackage) =>
    (subpackage.pages ?? []).map((page) => `${subpackage.root}/${page}`),
  ),
];
const requiredPageOutputs = pageRoots.flatMap((page) =>
  ['.js', '.json', '.wxml'].map((extension) => `${page}${extension}`),
);
const missingPageOutputs = requiredPageOutputs.filter(
  (relative) => !existsSync(path.join(root, relative)),
);
const pageWebViews = pageRoots.filter((page) =>
  /<web-view\b/i.test(readFileSync(path.join(root, `${page}.wxml`), 'utf8')),
);

if (
  projectConfig.compileType !== 'miniprogram' ||
  !['dist', 'dist/', './dist', './dist/'].includes(projectConfig.miniprogramRoot) ||
  tabs.length !== 2 ||
  tabs[0]?.pagePath !== 'pages/home/index' ||
  tabs[1]?.pagePath !== 'pages/mine/index' ||
  missingPageOutputs.length > 0 ||
  pageWebViews.length > 0
) {
  throw new Error('WeChat output or project configuration failed the Gate 9 integrity contract.');
}

function filesUnder(directory) {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const absolute = path.join(directory, entry.name);
    return entry.isDirectory() ? filesUnder(absolute) : [absolute];
  });
}

function category(relative) {
  const extension = path.extname(relative).toLowerCase();
  if (['.js', '.wxs'].includes(extension)) return 'javascript';
  if (['.wxss', '.css'].includes(extension)) return 'styles';
  if (extension === '.wxml') return 'markup';
  if (extension === '.json') return 'configuration';
  if (['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif'].includes(extension)) {
    return 'images';
  }
  return 'other';
}

const entries = filesUnder(root).map((absolute) => {
  const relative = path.relative(root, absolute).replaceAll('\\', '/');
  return {
    relative,
    bytes: statSync(absolute).size,
    package: relative.startsWith('package-profile/') ? 'profile-subpackage' : 'main',
    category: category(relative),
  };
});
const totalBytes = entries.reduce((total, entry) => total + entry.bytes, 0);
const mainEntries = entries.filter((entry) => entry.package === 'main');
const mainBytes = mainEntries.reduce((total, entry) => total + entry.bytes, 0);
const categories = Object.fromEntries(
  ['javascript', 'styles', 'markup', 'configuration', 'images', 'other'].map((name) => {
    const bytes = mainEntries
      .filter((entry) => entry.category === name)
      .reduce((total, entry) => total + entry.bytes, 0);
    return [name, { bytes, percentOfMain: Number(((bytes / mainBytes) * 100).toFixed(2)) }];
  }),
);

console.log(
  JSON.stringify(
    {
      outputRoot: path.relative(process.cwd(), root).replaceAll('\\', '/'),
      integrity: {
        compileType: projectConfig.compileType,
        miniprogramRoot: projectConfig.miniprogramRoot,
        appIdMode: projectConfig.appid === 'touristappid' ? 'TOURIST_PLACEHOLDER' : 'USER_SUPPLIED',
        pageCount: pageRoots.length,
        tabPaths: tabs.map((tab) => tab.pagePath),
        missingPageOutputs,
        pageWebViews,
      },
      fileCount: entries.length,
      totalBytes,
      mainPackageBytes: mainBytes,
      mainPackageKiB: Number((mainBytes / 1024).toFixed(2)),
      profileSubpackageBytes: totalBytes - mainBytes,
      categories,
      largestMainFiles: mainEntries
        .sort((left, right) => right.bytes - left.bytes)
        .slice(0, 10)
        .map(({ relative, bytes, category: fileCategory }) => ({
          path: relative,
          bytes,
          category: fileCategory,
        })),
    },
    null,
    2,
  ),
);
