/* global structuredClone */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const f2Root = join(here, '..');
const f1Root = join(f2Root, '..', 'gate-1a-f1');
const f1Source = JSON.parse(
  readFileSync(join(f1Root, 'answer-mystery-gate-1a-f1.pen'), 'utf8'),
);

const sourceResult = f1Source.children.find((node) => node.id === 'screen-04-result');
const sourceShare = f1Source.children.find((node) => node.id === 'screen-07-share-result');

if (!sourceResult || !sourceShare) {
  throw new Error('Gate 1A-F1 Result Reveal or Share Result source board is missing.');
}

let nodeSequence = 0;
const uid = (prefix = 'node') => `f2-${prefix}-${String(++nodeSequence).padStart(5, '0')}`;

const C = {
  immersive: '#10110F',
  surface: '#171814',
  raised: '#242520',
  archive: '#F1ECE3',
  archiveSurface: '#F8F4EC',
  ink: '#191A17',
  inkMuted: '#676258',
  bone: '#F4EEE5',
  boneMuted: '#AAA397',
  gold: '#B9985C',
  sanguo: '#A94736',
  greek: '#507A80',
  rpg: '#727896',
  hairlineDark: '#FFFFFF1F',
  hairlineLight: '#1A1B181F',
};

const stroke = (fill, thickness = 1, align = 'inside') => ({ align, thickness, fill });

function frame({
  id = uid('frame'), name, x = 0, y = 0, width, height, fill,
  cornerRadius, frameStroke, clip, opacity, theme, children = [],
}) {
  return {
    type: 'frame', id, name: name ?? id, x, y, width, height,
    ...(fill ? { fill } : {}),
    ...(cornerRadius !== undefined ? { cornerRadius } : {}),
    ...(frameStroke ? { stroke: frameStroke } : {}),
    ...(clip !== undefined ? { clip } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
    ...(theme ? { theme } : {}),
    children,
  };
}

function rect({
  id = uid('rect'), name, x = 0, y = 0, width, height, fill,
  cornerRadius, rectStroke, opacity,
}) {
  return {
    type: 'rectangle', id, name: name ?? id, x, y, width, height,
    ...(fill ? { fill } : {}),
    ...(cornerRadius !== undefined ? { cornerRadius } : {}),
    ...(rectStroke ? { stroke: rectStroke } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
  };
}

function text({
  id = uid('text'), name, content, x = 0, y = 0, width, height,
  size = 15, weight = 400, color = C.ink, family = 'Noto Sans SC',
  lineHeight, letterSpacing, align, opacity,
}) {
  return {
    type: 'text', id, name: name ?? id, content, x, y, width, height,
    fill: color, fontFamily: family, fontSize: size, fontWeight: weight,
    ...(lineHeight ? { lineHeight } : {}),
    ...(letterSpacing !== undefined ? { letterSpacing } : {}),
    ...(align ? { textAlign: align } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
    textGrowth: 'fixed-width-height',
  };
}

function imageSlot({ name, x, y, width, height, cornerRadius = 0, fallback = '#2A2B27' }) {
  return rect({ name, x, y, width, height, fill: fallback, cornerRadius });
}

function rule({ x, y, width, color = C.hairlineLight, height = 1 }) {
  return rect({ x, y, width, height, fill: color });
}

function eyebrow({ content, x, y, width, color = C.sanguo, align }) {
  return text({ content, x, y, width, height: 18, size: 10, weight: 700, color, letterSpacing: 1.5, align });
}

function title({ content, x, y, width, color = C.ink, size = 42, align }) {
  return text({ content, x, y, width, height: size * 1.45, size, weight: 600, color, family: 'Noto Serif SC', align });
}

function boardHeader({ index, kicker, heading, description, accent = C.sanguo }) {
  return [
    eyebrow({ content: `${index} / ${kicker}`, x: 72, y: 58, width: 560, color: accent }),
    title({ content: heading, x: 72, y: 92, width: 980, size: 44 }),
    text({ content: description, x: 74, y: 158, width: 1040, height: 30, size: 14, weight: 500, color: C.inkMuted }),
    text({ content: 'GATE 1A-F2', x: 1304, y: 74, width: 224, height: 26, size: 12, weight: 700, color: accent, letterSpacing: 1.4, align: 'right' }),
    rule({ x: 72, y: 208, width: 1456, color: '#1A1B1826' }),
  ];
}

function cloneWithFreshIds(source, prefix) {
  const cloned = structuredClone(source);
  const visit = (value) => {
    if (!value || typeof value !== 'object') return;
    if ('id' in value) value.id = uid(prefix);
    if (Array.isArray(value.children)) value.children.forEach(visit);
  };
  visit(cloned);
  return cloned;
}

function findByName(node, name) {
  if (node.name === name) return node;
  for (const child of node.children ?? []) {
    const found = findByName(child, name);
    if (found) return found;
  }
  return null;
}

function clonedResult({ name, prefix, x, y = 0, assetName }) {
  const board = cloneWithFreshIds(sourceResult, prefix);
  board.name = name;
  board.x = x;
  board.y = y;
  const asset = findByName(board, 'Asset / Identity / Zhuge Liang / Result');
  if (!asset) throw new Error(`Missing Result asset slot for ${name}.`);
  asset.name = assetName;
  return board;
}

function clonedShare({ name, prefix, x, y = 900, assetName }) {
  const board = cloneWithFreshIds(sourceShare, prefix);
  board.name = name;
  board.x = x;
  board.y = y;
  const asset = findByName(board, 'Asset / Identity / Zhuge Liang / Share');
  if (!asset) throw new Error(`Missing Share asset slot for ${name}.`);
  asset.name = assetName;
  return board;
}

const comparisonResults = [
  clonedResult({ name: '01 — Character Style A / Result', prefix: 'style-a-result', x: 0, assetName: 'Asset / Character Style A / Result' }),
  clonedResult({ name: '02 — Character Style B / Result', prefix: 'style-b-result', x: 430, assetName: 'Asset / Character Style B / Result' }),
  clonedResult({ name: '03 — Character Style C / Result', prefix: 'style-c-result', x: 860, assetName: 'Asset / Character Style C / Result' }),
];

const comparisonShares = [
  clonedShare({ name: '04 — Character Style A / Share', prefix: 'style-a-share', x: 0, assetName: 'Asset / Character Style A / Share' }),
  clonedShare({ name: '05 — Character Style B / Share', prefix: 'style-b-share', x: 1120, assetName: 'Asset / Character Style B / Share' }),
  clonedShare({ name: '06 — Character Style C / Share', prefix: 'style-c-share', x: 2240, assetName: 'Asset / Character Style C / Share' }),
];

const candidateResult = clonedResult({
  name: '09 — Result Reveal / Silhouette Candidate', prefix: 'recommended-result', x: 1290,
  assetName: 'Asset / Character Recommended / Result',
});

const candidateShare = clonedShare({
  name: '10 — Share Result / Silhouette Candidate', prefix: 'recommended-share', x: 3360,
  assetName: 'Asset / Character Recommended / Share',
});

function proofLabel({ x, y, index, name, cue }) {
  return frame({
    x, y, width: 318, height: 52, fill: '#10110FDC', cornerRadius: 12,
    frameStroke: stroke('#FFFFFF22'),
    children: [
      text({ content: index, x: 14, y: 11, width: 30, height: 28, size: 11, weight: 700, color: C.gold }),
      text({ content: name, x: 48, y: 8, width: 92, height: 24, size: 14, weight: 700, color: C.bone, family: 'Noto Serif SC' }),
      text({ content: cue, x: 48, y: 30, width: 246, height: 16, size: 9, weight: 500, color: C.boneMuted }),
    ],
  });
}

function sixRoleBoard() {
  const roleLabels = [
    ['01', '诸葛亮', '羽扇 · 高冠 · 克制站姿'],
    ['02', '曹操', '重甲 · 长剑 · 压迫披风'],
    ['03', '刘备', '开放手势 · 双剑 · 宽袖'],
    ['04', '赵云', '长枪 · 轻甲 · 快速轮廓'],
    ['05', '司马懿', '卷轴 · 文官冠 · 收敛姿态'],
    ['06', '孙权', '王冠 · 佩剑 · 江东水势'],
  ];
  const overlays = roleLabels.map(([index, roleName, cue], position) => {
    const column = position % 3;
    const row = Math.floor(position / 3);
    return proofLabel({ x: 88 + column * 352, y: 468 + row * 352, index, name: roleName, cue });
  });

  return frame({
    id: 'board-07-character-six-roles', name: '07 — Character System / Six Roles',
    x: 0, y: 2460, width: 1600, height: 1100, fill: '#ECE7DE', clip: true, theme: 'Three Kingdoms',
    children: [
      ...boardHeader({
        index: '07', kicker: 'SCALABILITY / SIX IDENTITIES', heading: '同一母系统，六种可辨认身份',
        description: 'B「边光层叠半剪影」扩展验证：不依赖写实五官，仍通过轮廓、姿态、服装与道具区分角色。',
      }),
      imageSlot({ name: 'Asset / Character System / Six Roles', x: 72, y: 238, width: 1056, height: 704, cornerRadius: 24 }),
      ...overlays,
      frame({
        x: 1152, y: 238, width: 376, height: 704, fill: C.surface, cornerRadius: 24,
        children: [
          eyebrow({ content: 'SYSTEM READOUT', x: 28, y: 30, width: 260, color: C.gold }),
          text({ content: '脸部低信息\n身份高信息', x: 28, y: 66, width: 300, height: 90, size: 30, weight: 600, color: C.bone, family: 'Noto Serif SC', lineHeight: 42 }),
          rule({ x: 28, y: 182, width: 320, color: C.hairlineDark }),
          text({ content: '1  外轮廓先成立\n2  姿态表达权力关系\n3  服装体块控制时代感\n4  标志道具锁定身份\n5  头部结构做最后确认', x: 28, y: 216, width: 304, height: 190, size: 14, weight: 600, color: '#E7E0D5', lineHeight: 36 }),
          frame({ x: 28, y: 442, width: 320, height: 108, fill: '#242520', cornerRadius: 18, children: [
            eyebrow({ content: 'PRODUCTION RECIPE', x: 18, y: 16, width: 220, color: C.sanguo }),
            text({ content: '1 个身份 = 1 个主轮廓\n+ 1 个姿态 + 1 个标志道具', x: 18, y: 46, width: 280, height: 52, size: 13, weight: 600, color: C.bone, lineHeight: 22 }),
          ] }),
          text({ content: '验证结论', x: 28, y: 590, width: 96, height: 24, size: 11, weight: 700, color: C.gold, letterSpacing: 1 }),
          text({ content: '六个身份在统一明暗、材质与场景规则下\n仍保持不同重心，可支撑批量生产验证。', x: 28, y: 622, width: 304, height: 64, size: 13, weight: 500, color: C.boneMuted, lineHeight: 22 }),
        ],
      }),
      text({ content: 'PROOF ASSET — 用于系统扩展验证，非最终量产人物包。', x: 72, y: 1014, width: 1456, height: 22, size: 11, weight: 600, color: C.inkMuted, align: 'center', letterSpacing: 0.8 }),
    ],
  });
}

function worldCard({ x, accent, world, identity, cue, assetName }) {
  return frame({
    x, y: 246, width: 464, height: 708, fill: C.surface, cornerRadius: 24, clip: true,
    children: [
      imageSlot({ name: assetName, x: 0, y: 0, width: 464, height: 464 }),
      rect({ x: 0, y: 428, width: 464, height: 44, fill: '#10110FDC' }),
      eyebrow({ content: world, x: 24, y: 496, width: 300, color: accent }),
      text({ content: identity, x: 24, y: 528, width: 360, height: 44, size: 28, weight: 600, color: C.bone, family: 'Noto Serif SC' }),
      text({ content: cue, x: 24, y: 588, width: 410, height: 72, size: 12, weight: 500, color: C.boneMuted, lineHeight: 22 }),
      rect({ x: 24, y: 678, width: 88, height: 3, fill: accent, cornerRadius: 2 }),
    ],
  });
}

function crossWorldBoard() {
  return frame({
    id: 'board-08-character-cross-world', name: '08 — Character System / Cross World',
    x: 1680, y: 2460, width: 1600, height: 1100, fill: '#ECE7DE', clip: true, theme: 'Core',
    children: [
      ...boardHeader({
        index: '08', kicker: 'CROSS-WORLD / ONE VISUAL GRAMMAR', heading: '母视觉一致，世界气候各自成立',
        description: '角色层级、弱五官与边缘光保持一致；头部、道具、服装体块、环境与 Accent 随世界变化。', accent: C.greek,
      }),
      worldCard({ x: 72, accent: C.sanguo, world: '三国 / EASTERN HISTORY', identity: '诸葛亮', cue: '羽扇、高冠与收敛站姿；暖金逆光和城门纵深只承担世界识别。', assetName: 'Asset / Character Cross World / Zhuge Liang' }),
      worldCard({ x: 568, accent: C.greek, world: '希腊神话 / WESTERN MYTH', identity: '雅典娜', cue: '冠盔、长矛与低位圆盾；石灰岩月色和氧化青绿保持冷静策略感。', assetName: 'Asset / Character Cross World / Athena' }),
      worldCard({ x: 1064, accent: C.rpg, world: 'RPG / GAME FANTASY', identity: '战术法师', cue: '不对称高领、实用法杖与地图平面；岩谷雾色和灰紫 Accent 避开炫技魔法。', assetName: 'Asset / Character Cross World / Tactical Mage' }),
      text({ content: 'SYSTEM CONSTANTS / layered silhouette · weak-face detail · restrained rim light · editorial crop · world accent', x: 72, y: 1010, width: 1456, height: 22, size: 10, weight: 700, color: C.inkMuted, align: 'center', letterSpacing: 0.35 }),
    ],
  });
}

function tierCard({ x, tier, titleText, purpose, ruleText, accent, dark = false }) {
  const background = dark ? C.surface : C.archiveSurface;
  const foreground = dark ? C.bone : C.ink;
  const muted = dark ? C.boneMuted : C.inkMuted;
  return frame({
    x, y: 228, width: 454, height: 270, fill: background, cornerRadius: 24,
    frameStroke: stroke(dark ? '#FFFFFF17' : '#1A1B1812'),
    children: [
      eyebrow({ content: tier, x: 24, y: 24, width: 180, color: accent }),
      text({ content: titleText, x: 24, y: 58, width: 360, height: 38, size: 25, weight: 600, color: foreground, family: 'Noto Serif SC' }),
      text({ content: purpose, x: 24, y: 108, width: 402, height: 58, size: 12, weight: 500, color: muted, lineHeight: 21 }),
      rule({ x: 24, y: 184, width: 406, color: dark ? C.hairlineDark : C.hairlineLight }),
      text({ content: ruleText, x: 24, y: 204, width: 402, height: 44, size: 11, weight: 700, color: accent, lineHeight: 19 }),
    ],
  });
}

function characterSpecBoard() {
  return frame({
    id: 'board-15-character-system-spec', name: '15 — Character System Spec',
    x: 3360, y: 2460, width: 1600, height: 1200, fill: '#ECE7DE', clip: true, theme: 'Core',
    children: [
      ...boardHeader({
        index: '15', kicker: 'CHARACTER ASSET TIERS / V1 RULES', heading: '数百身份的可生产视觉规则',
        description: 'Tier 1 半剪影是 V1 默认人物资产；Tier 0 属于世界，Tier 2 只为未来少数旗舰场景保留。',
      }),
      tierCard({ x: 72, tier: 'TIER 0', titleText: 'World Visual', purpose: 'Home · World Entry · World Card\n不属于具体人物，负责世界气候与场景锚点。', ruleText: 'NO CHARACTER IDENTITY\n场景先于角色生产', accent: C.greek }),
      tierCard({ x: 573, tier: 'TIER 1 / DEFAULT', titleText: 'Identity Silhouette', purpose: 'Result · 图鉴 · 分享卡 · 历史记录\n角色默认资产，可规模化且不依赖写实五官。', ruleText: 'V1 PRODUCTION STANDARD\n轮廓 + 姿态 + 道具', accent: C.sanguo, dark: true }),
      tierCard({ x: 1074, tier: 'TIER 2 / FUTURE', titleText: 'Premium Illustration', purpose: '旗舰宣传 · 特殊世界 · 高级卡面 · 活动\n只为极少数重点身份制作，不是基础依赖。', ruleText: 'OPTIONAL / NOT IN GATE 1A\n禁止反向成为默认', accent: C.gold }),
      frame({ x: 72, y: 536, width: 420, height: 498, fill: C.surface, cornerRadius: 24, children: [
        eyebrow({ content: 'RECOGNITION ORDER', x: 26, y: 26, width: 260, color: C.gold }),
        text({ content: '01  Silhouette\n02  Pose\n03  Costume Shape\n04  Iconic Prop\n05  Headwear\n06  World Lighting\n07  Environment\n08  Typography / Name', x: 26, y: 68, width: 350, height: 316, size: 16, weight: 600, color: C.bone, lineHeight: 38 }),
        text({ content: 'Face likeness is not an identity dependency.', x: 26, y: 430, width: 340, height: 32, size: 11, weight: 700, color: C.sanguo, letterSpacing: 0.5 }),
      ] }),
      frame({ x: 520, y: 536, width: 466, height: 498, fill: C.archiveSurface, cornerRadius: 24, frameStroke: stroke('#1A1B1812'), children: [
        eyebrow({ content: 'TIER 1 ANATOMY', x: 26, y: 26, width: 220, color: C.sanguo }),
        text({ content: '轮廓', x: 26, y: 66, width: 80, height: 26, size: 15, weight: 700 }),
        text({ content: '先在 32–64 px 判断身份重心', x: 132, y: 68, width: 298, height: 24, size: 12, color: C.inkMuted }),
        text({ content: '明暗', x: 26, y: 112, width: 80, height: 26, size: 15, weight: 700 }),
        text({ content: '2–4 层；脸始终低于衣纹信息量', x: 132, y: 114, width: 298, height: 24, size: 12, color: C.inkMuted }),
        text({ content: '边光', x: 26, y: 158, width: 80, height: 26, size: 15, weight: 700 }),
        text({ content: '只沿关键轮廓，禁爆光与粒子喷发', x: 132, y: 160, width: 298, height: 24, size: 12, color: C.inkMuted }),
        text({ content: '材质', x: 26, y: 204, width: 80, height: 26, size: 15, weight: 700 }),
        text({ content: '布、甲、纸、石只在暗部内可见', x: 132, y: 206, width: 298, height: 24, size: 12, color: C.inkMuted }),
        text({ content: '裁切', x: 26, y: 250, width: 80, height: 26, size: 15, weight: 700 }),
        text({ content: 'Result 右权重；Share 保留收藏感', x: 132, y: 252, width: 298, height: 24, size: 12, color: C.inkMuted }),
        text({ content: 'Accent', x: 26, y: 296, width: 80, height: 26, size: 15, weight: 700 }),
        text({ content: '从 worldId 取值，不以角色随意改色', x: 132, y: 298, width: 298, height: 24, size: 12, color: C.inkMuted }),
        rule({ x: 26, y: 354, width: 414, color: C.hairlineLight }),
        text({ content: '默认禁用\n清晰写实脸 · 影视定妆照 · 抽卡框 · SSR 光效 · 仅靠名字区分', x: 26, y: 380, width: 414, height: 84, size: 12, weight: 600, color: C.sanguo, lineHeight: 24 }),
      ] }),
      frame({ x: 1014, y: 536, width: 514, height: 498, fill: C.surface, cornerRadius: 24, children: [
        eyebrow({ content: 'FUTURE STUDIO CONTRACT / DESIGN ONLY', x: 26, y: 26, width: 390, color: C.gold }),
        text({ content: 'characterId\nworldId\nsilhouetteAsset\nportraitAssetOptional\nbackgroundAssetOptional\naccent\nvisualVariant\nassetVersion', x: 26, y: 72, width: 286, height: 296, size: 17, weight: 600, color: C.bone, lineHeight: 36 }),
        text({ content: 'required\nrequired\nrequired / Tier 1\noptional / Tier 2\noptional\nworld token\nstyle variant\nversion string', x: 304, y: 72, width: 180, height: 296, size: 11, weight: 500, color: C.boneMuted, lineHeight: 36, align: 'right' }),
        rule({ x: 26, y: 394, width: 462, color: C.hairlineDark }),
        text({ content: '本轮只定义视觉字段，不实现 Studio、数据库或内容生产管线。', x: 26, y: 422, width: 452, height: 48, size: 12, weight: 700, color: C.sanguo, lineHeight: 20 }),
      ] }),
      text({ content: 'DEFAULT = TIER 1 / LUMINOUS RELIEF SEMI-SILHOUETTE  ·  HUMAN VISUAL ACCEPTANCE PENDING', x: 72, y: 1116, width: 1456, height: 24, size: 11, weight: 700, color: C.inkMuted, align: 'center', letterSpacing: 0.8 }),
    ],
  });
}

function logoAsset(direction, role, x, y, width, height, fallback = '#DDD8CF') {
  return imageSlot({ name: `Asset / Logo / ${direction} / ${role}`, x, y, width, height, fallback });
}

function wordmark({ x, y, width, size, color, family, weight, tracking, align, name = 'Chinese Wordmark / 答案秘境' }) {
  return text({
    name, content: '答案秘境', x, y, width, height: size * 1.5, size, weight,
    color, family, letterSpacing: tracking, align,
  });
}

function smallLogoTest({ direction, x, y, size }) {
  return [
    frame({ x, y, width: 54, height: 54, fill: C.archive, cornerRadius: 14, frameStroke: stroke('#1A1B1812'), children: [
      logoAsset(direction, `Small / ${size}`, (54 - size) / 2, (54 - size) / 2, size, size, C.archive),
    ] }),
    text({ content: `${size}px`, x: x + 68, y: y + 16, width: 70, height: 22, size: 11, weight: 700, color: C.inkMuted }),
  ];
}

function logoBoard({
  id, name, x, direction, concept, conceptEn, description, accent,
  wordmarkFamily, wordmarkWeight, tracking,
}) {
  const index = direction === 'A' ? '12' : direction === 'B' ? '13' : '14';
  return frame({
    id, name, x, y: 3780, width: 1600, height: 1200, fill: '#ECE7DE', clip: true, theme: 'Core',
    children: [
      ...boardHeader({ index, kicker: `LOGO DIRECTION ${direction} / ${conceptEn}`, heading: concept, description, accent }),
      frame({ x: 72, y: 238, width: 648, height: 344, fill: C.surface, cornerRadius: 26, children: [
        eyebrow({ content: 'DARK BACKGROUND / HORIZONTAL LOCKUP', x: 26, y: 24, width: 360, color: accent }),
        frame({ x: 28, y: 86, width: 128, height: 128, fill: C.archive, cornerRadius: 24, children: [
          logoAsset(direction, 'Dark / Brand Mark', 16, 16, 96, 96, C.archive),
        ] }),
        wordmark({ x: 188, y: 102, width: 390, size: 46, color: C.bone, family: wordmarkFamily, weight: wordmarkWeight, tracking }),
        text({ content: 'ANSWER MYSTERY', x: 190, y: 174, width: 310, height: 24, size: 10, weight: 700, color: C.boneMuted, letterSpacing: 2.1 }),
        rule({ x: 28, y: 248, width: 592, color: C.hairlineDark }),
        text({ content: '中文主标优先；英文只作为低层级辅助信息。', x: 28, y: 272, width: 592, height: 24, size: 11, weight: 600, color: C.boneMuted }),
      ] }),
      frame({ x: 752, y: 238, width: 776, height: 344, fill: C.archiveSurface, cornerRadius: 26, frameStroke: stroke('#1A1B1812'), children: [
        eyebrow({ content: 'LIGHT BACKGROUND / BRAND MARK + WORDMARK', x: 28, y: 24, width: 420, color: accent }),
        logoAsset(direction, 'Light / Brand Mark', 38, 78, 190, 190, C.archiveSurface),
        wordmark({ x: 276, y: 104, width: 420, size: 52, color: C.ink, family: wordmarkFamily, weight: wordmarkWeight, tracking }),
        text({ content: conceptEn, x: 280, y: 182, width: 340, height: 24, size: 11, weight: 700, color: accent, letterSpacing: 1.4 }),
        text({ content: 'Brand Mark', x: 38, y: 286, width: 190, height: 20, size: 10, weight: 600, color: C.inkMuted, align: 'center' }),
        text({ content: 'Chinese Wordmark', x: 276, y: 286, width: 420, height: 20, size: 10, weight: 600, color: C.inkMuted }),
      ] }),
      frame({ x: 72, y: 614, width: 388, height: 486, fill: C.archiveSurface, cornerRadius: 24, frameStroke: stroke('#1A1B1812'), children: [
        eyebrow({ content: 'SMALL SIZE / 16 · 24 · 32', x: 24, y: 24, width: 290, color: accent }),
        ...smallLogoTest({ direction, x: 24, y: 72, size: 16 }),
        ...smallLogoTest({ direction, x: 24, y: 142, size: 24 }),
        ...smallLogoTest({ direction, x: 24, y: 212, size: 32 }),
        rule({ x: 24, y: 294, width: 340, color: C.hairlineLight }),
        eyebrow({ content: 'COMPACT LOCKUP', x: 24, y: 320, width: 180, color: C.inkMuted }),
        frame({ x: 24, y: 354, width: 340, height: 86, fill: C.archive, cornerRadius: 18, children: [
          logoAsset(direction, 'Compact / Brand Mark', 14, 15, 56, 56, C.archive),
          wordmark({ x: 86, y: 21, width: 226, size: 27, color: C.ink, family: wordmarkFamily, weight: wordmarkWeight, tracking: tracking * 0.72 }),
        ] }),
      ] }),
      frame({ x: 488, y: 614, width: 492, height: 486, fill: C.surface, cornerRadius: 24, children: [
        eyebrow({ content: 'APP ICON / FAVICON PREVIEW', x: 24, y: 24, width: 320, color: accent }),
        frame({ x: 24, y: 72, width: 176, height: 176, fill: C.archive, cornerRadius: 42, children: [
          logoAsset(direction, 'App Icon / Large', 26, 26, 124, 124, C.archive),
        ] }),
        frame({ x: 224, y: 104, width: 112, height: 112, fill: C.archive, cornerRadius: 28, children: [
          logoAsset(direction, 'App Icon / Medium', 18, 18, 76, 76, C.archive),
        ] }),
        frame({ x: 360, y: 128, width: 64, height: 64, fill: C.archive, cornerRadius: 16, children: [
          logoAsset(direction, 'Favicon', 16, 16, 32, 32, C.archive),
        ] }),
        rule({ x: 24, y: 284, width: 444, color: C.hairlineDark }),
        wordmark({ x: 24, y: 314, width: 360, size: 34, color: C.bone, family: wordmarkFamily, weight: wordmarkWeight, tracking }),
        text({ content: 'Product header / 390 px', x: 24, y: 372, width: 280, height: 22, size: 10, weight: 700, color: C.boneMuted, letterSpacing: 1 }),
        rect({ x: 24, y: 416, width: 444, height: 2, fill: accent, cornerRadius: 1 }),
      ] }),
      frame({ x: 1008, y: 614, width: 520, height: 486, fill: C.surface, cornerRadius: 24, clip: true, children: [
        eyebrow({ content: 'RESULT / SHARE CONTEXT', x: 24, y: 24, width: 300, color: accent }),
        frame({ x: 24, y: 66, width: 222, height: 358, fill: '#0E0F0D', cornerRadius: 18, frameStroke: stroke('#FFFFFF16'), children: [
          frame({ x: 14, y: 14, width: 36, height: 36, fill: C.archive, cornerRadius: 9, children: [logoAsset(direction, 'Result Context / Mark', 4, 4, 28, 28, C.archive)] }),
          wordmark({ x: 58, y: 20, width: 140, size: 14, color: C.bone, family: wordmarkFamily, weight: wordmarkWeight, tracking: tracking * 0.45 }),
          eyebrow({ content: '你的三国身份', x: 18, y: 88, width: 150, color: C.sanguo }),
          text({ content: '诸葛亮', x: 18, y: 116, width: 176, height: 40, size: 29, weight: 600, color: C.bone, family: 'Noto Serif SC' }),
          text({ content: '87', x: 18, y: 188, width: 98, height: 72, size: 54, weight: 500, color: C.gold, family: 'Noto Serif SC' }),
          text({ content: '%\n契合度', x: 104, y: 204, width: 68, height: 46, size: 10, weight: 600, color: C.boneMuted, lineHeight: 18 }),
          rule({ x: 18, y: 276, width: 142, color: accent, height: 2 }),
          text({ content: '远见 · 克制 · 谋略', x: 18, y: 302, width: 184, height: 22, size: 10, weight: 600, color: C.bone }),
        ] }),
        frame({ x: 270, y: 66, width: 226, height: 358, fill: C.archive, cornerRadius: 18, children: [
          frame({ x: 18, y: 18, width: 190, height: 64, fill: C.surface, cornerRadius: 16, children: [
            frame({ x: 10, y: 10, width: 44, height: 44, fill: C.archive, cornerRadius: 11, children: [logoAsset(direction, 'Share Context / Mark', 6, 6, 32, 32, C.archive)] }),
            wordmark({ x: 66, y: 15, width: 112, size: 15, color: C.bone, family: wordmarkFamily, weight: wordmarkWeight, tracking: tracking * 0.38 }),
          ] }),
          eyebrow({ content: 'SHARE RESULT', x: 18, y: 110, width: 170, color: accent }),
          text({ content: '诸葛亮', x: 18, y: 140, width: 182, height: 38, size: 28, weight: 600, color: C.ink, family: 'Noto Serif SC' }),
          text({ content: '87%', x: 18, y: 194, width: 170, height: 60, size: 44, weight: 500, color: accent, family: 'Noto Serif SC' }),
          text({ content: '远见  ·  克制\n谋略  ·  长期判断', x: 18, y: 272, width: 180, height: 54, size: 11, weight: 600, color: C.inkMuted, lineHeight: 22 }),
        ] }),
        text({ content: 'Context test: logo supports identity; it never competes with 87%.', x: 24, y: 446, width: 472, height: 20, size: 9, weight: 700, color: C.boneMuted, align: 'center' }),
      ] }),
      text({ content: 'IMAGEGEN BRAND MARK + EDITABLE NATIVE WORDMARK / FINAL VECTOR MASTER AFTER HUMAN DIRECTION SELECTION', x: 72, y: 1140, width: 1456, height: 22, size: 10, weight: 700, color: C.inkMuted, align: 'center', letterSpacing: 0.8 }),
    ],
  });
}

const document = {
  version: '2.0',
  themes: structuredClone(f1Source.themes),
  variables: structuredClone(f1Source.variables),
  children: [
    ...comparisonResults,
    candidateResult,
    ...comparisonShares,
    candidateShare,
    sixRoleBoard(),
    crossWorldBoard(),
    characterSpecBoard(),
    logoBoard({
      id: 'board-12-logo-direction-a', name: '12 — Logo Direction A', x: 0, direction: 'A',
      concept: '门隙字场 / Threshold Cut', conceptEn: 'WORDMARK-LED',
      description: '字标领衔。沉静的不对称实形作为编辑式停顿，负空间只暗示边界，不画一扇门。',
      accent: C.gold, wordmarkFamily: 'Noto Serif SC', wordmarkWeight: 600, tracking: 2.2,
    }),
    logoBoard({
      id: 'board-13-logo-direction-b', name: '13 — Logo Direction B', x: 1680, direction: 'B',
      concept: '叠境 / Nested Veil', conceptEn: 'SYMBOL-LED',
      description: '符号领衔。三层世界色围绕一处安静空隙折叠，在单色轮廓与多世界色之间保持识别。',
      accent: C.greek, wordmarkFamily: 'Noto Sans SC', wordmarkWeight: 700, tracking: 1.4,
    }),
    logoBoard({
      id: 'board-14-logo-direction-c', name: '14 — Logo Direction C', x: 3360, direction: 'C',
      concept: '回响印记 / Echo Imprint', conceptEn: 'HYBRID SIGNATURE',
      description: '符号与中文字标形成一体签名。干切暗块与朱红回声强调“跨过边界之后，答案才显现”。',
      accent: C.sanguo, wordmarkFamily: 'Noto Serif SC', wordmarkWeight: 600, tracking: 1.2,
    }),
  ],
};

writeFileSync(join(f2Root, 'answer-mystery-gate-1a-f2.pen'), `${JSON.stringify(document, null, 2)}\n`, 'utf8');
