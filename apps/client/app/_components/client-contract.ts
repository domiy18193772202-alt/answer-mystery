export type WorldId = 'sanguo' | 'greek' | 'rpg';
export type ScreenId =
  | 'home'
  | 'world'
  | 'intro'
  | 'question'
  | 'reveal'
  | 'result'
  | 'share'
  | 'public-share'
  | 'energy'
  | 'benefits'
  | 'checkout'
  | 'account'
  | 'account-register'
  | 'account-login'
  | 'account-recover'
  | 'account-cancellation'
  | 'privacy'
  | 'terms'
  | 'support'
  | 'mystery'
  | 'historical-result'
  | 'collection'
  | 'worlds';
export type MotionMode = 'system' | 'full' | 'reduced';
export type NavigationId = 'explore' | 'discover' | 'collection' | 'mine';

export interface PublicPolicyView {
  readonly operatorName: string | null;
  readonly supportEmail: string | null;
  readonly effectiveDate: string | null;
  readonly icpNumber: string | null;
}

export type World = {
  id: WorldId;
  path: string;
  className: string;
  index: string;
  title: string;
  shortTitle: string;
  question: string;
  description: string;
  image: string;
  imageAlt: string;
  accent: string;
  questionCount: string;
  duration: string;
  status: string;
};

export const ASSET_ROOT = '/assets/gate-1b';

export const WORLDS: Record<WorldId, World> = {
  sanguo: {
    id: 'sanguo',
    path: '/world/three-kingdoms',
    className: 'world--sanguo',
    index: 'WORLD 01 / THREE KINGDOMS',
    title: '三国秘境',
    shortTitle: '三国',
    question: '你在三国会是谁？',
    description: '在乱世里，看你如何判断、组织与承担。',
    image: `${ASSET_ROOT}/world-three-kingdoms-threshold.png`,
    imageAlt: '从三国城门望向远处山川与城池，一位人物站在门槛前',
    accent: '#b44837',
    questionCount: '12 道选择',
    duration: '约 4 分钟',
    status: '主线世界',
  },
  greek: {
    id: 'greek',
    path: '/world/greek',
    className: 'world--greek',
    index: 'WORLD 02 / GREEK MYTH',
    title: '希腊神话',
    shortTitle: '希腊',
    question: '众声之中，你会如何守住自己的判断？',
    description: '在众声里，看你如何守住立场。',
    image: `${ASSET_ROOT}/world-greek-threshold.png`,
    imageAlt: '爱琴海边的石质神殿门庭，一位人物望向远方岛屿',
    accent: '#5b868c',
    questionCount: '内容筹备中',
    duration: '开放时间待定',
    status: '暂未开放',
  },
  rpg: {
    id: 'rpg',
    path: '/world/rpg',
    className: 'world--rpg',
    index: 'WORLD 03 / RPG',
    title: 'RPG 世界',
    shortTitle: 'RPG',
    question: '当地图未完成，你会选择怎样的路？',
    description: '在未知地图里，看你如何选择方向。',
    image: `${ASSET_ROOT}/world-rpg-threshold.png`,
    imageAlt: '月色下的幻想世界门庭与远方城堡，一位旅者站在门前',
    accent: '#7f86aa',
    questionCount: '内容筹备中',
    duration: '开放时间待定',
    status: '暂未开放',
  },
};

export const RESULT_IMAGE = `${ASSET_ROOT}/zhuge-liang-luminous-relief.png`;
export const RESULT_TRAITS = ['远见', '克制', '谋略', '长期判断'];

const RESULT_VISUALS: Readonly<Record<string, { image: string; imageAlt: string }>> = {
  'zhuge-liang': {
    image: RESULT_IMAGE,
    imageAlt: '诸葛亮边光层叠半剪影，羽扇与高冠形成清晰轮廓',
  },
};

export function resultVisualFor(characterId: string, displayName: string) {
  return (
    RESULT_VISUALS[characterId] ?? {
      image: WORLDS.sanguo.image,
      imageAlt: `${displayName}的三国身份结果，使用三国门庭视觉作为中性背景`,
    }
  );
}

export function screenFromPath(path: string): ScreenId {
  if (path === '/account/register') return 'account-register';
  if (path === '/account/login') return 'account-login';
  if (path === '/account/recover') return 'account-recover';
  if (path === '/account/cancellation') return 'account-cancellation';
  if (path === '/account') return 'account';
  if (path === '/legal/privacy') return 'privacy';
  if (path === '/legal/terms') return 'terms';
  if (path === '/support') return 'support';
  if (/^\/s\/[A-Za-z0-9_-]{43}$/.test(path)) return 'public-share';
  if (path === '/my-mystery/energy') return 'energy';
  if (path === '/my-mystery/benefits' || path.startsWith('/offer/')) return 'benefits';
  if (path.startsWith('/checkout/')) return 'checkout';
  if (/^\/my-mystery\/results\/[A-Za-z0-9._:-]+$/.test(path)) return 'historical-result';
  if (path.startsWith('/my-mystery')) return 'mystery';
  if (path.startsWith('/collection')) return 'collection';
  if (path.startsWith('/worlds')) return 'worlds';
  if (path.startsWith('/world/')) return 'world';
  if (/^\/test\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)?intro$/.test(path)) return 'intro';
  if (/^\/test\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)?question\/\d+$/.test(path)) {
    return 'question';
  }
  if (/^\/result\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)?reveal$/.test(path)) return 'reveal';
  if (/^\/result\/(?:[a-z0-9]+(?:-[a-z0-9]+)*\/)?share$/.test(path)) return 'share';
  if (/^\/result(?:\/[a-z0-9]+(?:-[a-z0-9]+)*)?$/.test(path)) return 'result';
  return 'home';
}

export function worldFromPath(path: string): WorldId {
  if (path.includes('/greek')) return 'greek';
  if (path.includes('/rpg')) return 'rpg';
  return 'sanguo';
}

export function isArchiveScreen(screen: ScreenId) {
  return [
    'mystery',
    'historical-result',
    'collection',
    'energy',
    'benefits',
    'checkout',
    'account',
    'account-register',
    'account-login',
    'account-recover',
    'account-cancellation',
    'privacy',
    'terms',
    'support',
  ].includes(screen);
}

export const NAVIGATION_PATHS: Record<NavigationId, string> = {
  explore: '/',
  discover: '/worlds',
  collection: '/collection',
  mine: '/my-mystery',
};

export function activeNavigationForScreen(screen: ScreenId): NavigationId {
  if (
    [
      'account',
      'account-register',
      'account-login',
      'account-recover',
      'account-cancellation',
      'privacy',
      'terms',
      'support',
    ].includes(screen)
  )
    return 'mine';
  if (['energy', 'benefits', 'checkout'].includes(screen)) return 'mine';
  if (screen === 'mystery' || screen === 'historical-result') return 'mine';
  if (screen === 'collection') return 'collection';
  if (screen === 'worlds' || screen === 'world') return 'discover';
  return 'explore';
}

export function shouldShowBottomNavigation(screen: ScreenId) {
  return ![
    'world',
    'intro',
    'question',
    'reveal',
    'result',
    'share',
    'public-share',
    'checkout',
    'account',
    'account-register',
    'account-login',
    'account-recover',
    'account-cancellation',
    'privacy',
    'terms',
    'support',
  ].includes(screen);
}
