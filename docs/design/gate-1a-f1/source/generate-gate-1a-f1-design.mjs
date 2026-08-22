import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outFile = join(here, '..', 'answer-mystery-gate-1a-f1.pen');

let sequence = 0;
const uid = (prefix = 'node') => `${prefix}-${String(++sequence).padStart(5, '0')}`;

const C = {
  immersive: '$--color-immersive-bg',
  immersiveSurface: '$--color-immersive-surface',
  immersiveRaised: '$--color-immersive-raised',
  archive: '$--color-archive-bg',
  archiveSurface: '$--color-archive-surface',
  textOnDark: '$--color-text-on-dark',
  textOnLight: '$--color-text-on-light',
  mutedDark: '$--color-muted-on-dark',
  mutedLight: '$--color-muted-on-light',
  hairlineDark: '$--color-hairline-dark',
  hairlineLight: '$--color-hairline-light',
  gold: '$--color-accent-gold',
  sanguo: '$--world-sanguo-accent',
  greek: '$--world-greek-accent',
  rpg: '$--world-rpg-accent',
};

const stroke = (fill, thickness = 1, align = 'inside') => ({ align, thickness, fill });
const shadow = (color = '#00000026', x = 0, y = 16, blur = 44, spread = 0) => ({
  type: 'shadow',
  shadowType: 'drop',
  color,
  offset: { x, y },
  blur,
  spread,
});

function frame({
  id = uid('frame'),
  name,
  x = 0,
  y = 0,
  width,
  height,
  fill,
  cornerRadius,
  stroke: frameStroke,
  effect,
  clip,
  opacity,
  reusable,
  layout,
  gap,
  padding,
  justifyContent,
  alignItems,
  theme,
  children = [],
}) {
  return {
    type: 'frame',
    id,
    name: name ?? id,
    x,
    y,
    width,
    height,
    ...(fill ? { fill } : {}),
    ...(cornerRadius !== undefined ? { cornerRadius } : {}),
    ...(frameStroke ? { stroke: frameStroke } : {}),
    ...(effect ? { effect } : {}),
    ...(clip !== undefined ? { clip } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
    ...(reusable ? { reusable: true } : {}),
    ...(layout ? { layout } : {}),
    ...(gap !== undefined ? { gap } : {}),
    ...(padding !== undefined ? { padding } : {}),
    ...(justifyContent ? { justifyContent } : {}),
    ...(alignItems ? { alignItems } : {}),
    ...(theme ? { theme } : {}),
    children,
  };
}

function rect({
  id = uid('rect'),
  name,
  x = 0,
  y = 0,
  width,
  height,
  fill,
  cornerRadius,
  stroke: rectStroke,
  effect,
  opacity,
  rotation,
}) {
  return {
    type: 'rectangle',
    id,
    name: name ?? id,
    x,
    y,
    width,
    height,
    ...(fill ? { fill } : {}),
    ...(cornerRadius !== undefined ? { cornerRadius } : {}),
    ...(rectStroke ? { stroke: rectStroke } : {}),
    ...(effect ? { effect } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
    ...(rotation !== undefined ? { rotation } : {}),
  };
}

function ellipse({ id = uid('ellipse'), name, x = 0, y = 0, width, height, fill, stroke: ellipseStroke, opacity }) {
  return {
    type: 'ellipse',
    id,
    name: name ?? id,
    x,
    y,
    width,
    height,
    ...(fill ? { fill } : {}),
    ...(ellipseStroke ? { stroke: ellipseStroke } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
  };
}

function text({
  id = uid('text'),
  name,
  content,
  x = 0,
  y = 0,
  width,
  height,
  size = 15,
  weight = 400,
  color = C.textOnDark,
  family = 'Noto Sans SC',
  lineHeight,
  letterSpacing,
  align,
  opacity,
}) {
  return {
    type: 'text',
    id,
    name: name ?? id,
    content,
    x,
    y,
    width,
    height,
    fill: color,
    fontFamily: family,
    fontSize: size,
    fontWeight: weight,
    ...(lineHeight ? { lineHeight } : {}),
    ...(letterSpacing !== undefined ? { letterSpacing } : {}),
    ...(align ? { textAlign: align } : {}),
    ...(opacity !== undefined ? { opacity } : {}),
    textGrowth: 'fixed-width-height',
  };
}

function imageSlot({ id, name, x, y, width, height, cornerRadius = 0, fallback = '#3A3A35' }) {
  return rect({ id, name, x, y, width, height, fill: fallback, cornerRadius });
}

function rule({ x, y, width, color = C.hairlineDark, opacity = 1, height = 1 }) {
  return rect({ x, y, width, height, fill: color, opacity });
}

function eyebrow({ content, x, y, width, color = C.gold, align }) {
  return text({ content, x, y, width, height: 18, size: 10, weight: 700, color, letterSpacing: 1.5, align });
}

function brand({ light = true, x = 20, y = 20, rightLabel }) {
  const fg = light ? C.textOnDark : C.textOnLight;
  const muted = light ? C.mutedDark : C.mutedLight;
  return [
    text({ name: 'Brand / Wordmark', content: '答案秘境', x, y, width: 150, height: 30, size: 20, weight: 600, color: fg, family: 'Noto Serif SC', letterSpacing: 1.2 }),
    rightLabel ? text({ content: rightLabel, x: 230, y: y + 3, width: 140, height: 22, size: 10, weight: 600, color: muted, letterSpacing: 1.2, align: 'right' }) : null,
  ].filter(Boolean);
}

function bottomNav({ y = 778, light = true, active = '探索' }) {
  const fg = light ? C.textOnDark : C.textOnLight;
  const muted = light ? C.mutedDark : C.mutedLight;
  const bg = light ? '#11120FEE' : '#F4EFE6F5';
  const labels = ['探索', '发现', '图鉴', '我的'];
  const children = [rule({ x: 0, y: 0, width: 390, color: light ? '#FFFFFF17' : '#1B1B1817' })];
  labels.forEach((label, index) => {
    const x = 14 + index * 92;
    children.push(
      text({ content: label, x, y: 22, width: 86, height: 24, size: 13, weight: label === active ? 700 : 500, color: label === active ? fg : muted, align: 'center' }),
    );
    if (label === active) children.push(rect({ x: x + 31, y: 51, width: 24, height: 2, fill: light ? C.gold : C.sanguo, cornerRadius: 1 }));
  });
  return frame({ name: 'Component / Core Bottom Navigation', id: uid('component-nav'), x: 0, y, width: 390, height: 66, fill: bg, reusable: true, children });
}

function primaryButton({ x, y, width, label, dark = false, accent = C.gold, trailing = '继续' }) {
  const bg = dark ? C.archive : C.immersiveRaised;
  const fg = dark ? C.textOnLight : C.textOnDark;
  const border = dark ? '#E9E2D540' : '#FFFFFF1F';
  return frame({
    name: `Component / Primary CTA / ${label}`,
    id: uid('component-cta'),
    x,
    y,
    width,
    height: 56,
    fill: bg,
    cornerRadius: 18,
    stroke: stroke(border, 1),
    reusable: true,
    children: [
      text({ content: label, x: 18, y: 16, width: width - 104, height: 26, size: 16, weight: 700, color: fg }),
      frame({ x: width - 54, y: 8, width: 40, height: 40, fill: dark ? '#1A1B1820' : '#FFFFFF10', cornerRadius: 14, children: [text({ content: trailing, x: 0, y: 11, width: 40, height: 20, size: trailing.length > 1 ? 9 : 18, weight: 700, color: accent, align: 'center' })] }),
    ],
  });
}

function choice({ x, y, width = 350, label, body, selected = false, index }) {
  const bg = selected ? C.archive : '#FFFFFF00';
  const fg = selected ? C.textOnLight : C.textOnDark;
  const muted = selected ? C.mutedLight : C.mutedDark;
  return frame({
    name: `Component / Choice / ${selected ? 'Selected' : 'Default'}`,
    id: uid('component-choice'),
    x,
    y,
    width,
    height: 74,
    fill: bg,
    cornerRadius: 16,
    stroke: stroke(selected ? '#F0E8DA' : '#FFFFFF25', 1),
    reusable: true,
    children: [
      rect({ x: 0, y: 0, width: 4, height: 74, fill: selected ? C.sanguo : '#00000000', cornerRadius: [16, 0, 0, 16] }),
      text({ content: index, x: 16, y: 17, width: 28, height: 22, size: 11, weight: 700, color: selected ? C.sanguo : C.gold, letterSpacing: 1 }),
      text({ content: label, x: 50, y: 13, width: width - 68, height: 22, size: 15, weight: 700, color: fg }),
      text({ content: body, x: 50, y: 40, width: width - 68, height: 22, size: 12, weight: 400, color: muted }),
    ],
  });
}

function worldRow({ y, assetId, assetName, number, title, body, meta, accent, featured = false }) {
  return frame({
    name: 'Component / World Entry Row',
    id: uid('component-world-row'),
    x: 16,
    y,
    width: 358,
    height: 166,
    fill: featured ? '#1A1B18' : '#151614',
    cornerRadius: 22,
    stroke: stroke(featured ? `${accent}` : '#FFFFFF17', 1),
    reusable: true,
    clip: true,
    children: [
      imageSlot({ id: assetId, name: assetName, x: 0, y: 0, width: 148, height: 166, cornerRadius: [22, 0, 0, 22] }),
      rect({ x: 122, y: 0, width: 28, height: 166, fill: '#15161480' }),
      eyebrow({ content: `WORLD ${number}`, x: 166, y: 20, width: 150, color: accent }),
      text({ content: title, x: 166, y: 46, width: 170, height: 34, size: 22, weight: 600, color: C.textOnDark, family: 'Noto Serif SC' }),
      text({ content: body, x: 166, y: 86, width: 172, height: 44, size: 12, weight: 400, color: C.mutedDark, lineHeight: 19 }),
      text({ content: meta, x: 166, y: 137, width: 164, height: 18, size: 10, weight: 600, color: accent, letterSpacing: 0.8 }),
    ],
  });
}

function screenFrame({ id, name, x, fill, children, theme = 'Core' }) {
  return frame({ id, name, x, y: 0, width: 390, height: 844, fill, clip: true, theme, children });
}

function homeScreen() {
  return screenFrame({
    id: 'screen-01-home',
    name: '01 — Explore Home',
    x: 0,
    fill: C.immersive,
    theme: 'Three Kingdoms',
    children: [
      ...brand({ rightLabel: 'EXPLORE / 01' }),
      frame({
        name: 'Home / Flagship World Threshold',
        x: 16,
        y: 62,
        width: 358,
        height: 354,
        fill: '#24231F',
        cornerRadius: [28, 28, 8, 8],
        clip: true,
        stroke: stroke('#FFFFFF18', 1),
        effect: shadow('#0000004D', 0, 20, 50),
        children: [
          imageSlot({ id: 'asset-home-sanguo', name: 'Asset / Three Kingdoms / Home Hero', x: 0, y: 0, width: 358, height: 354, cornerRadius: [28, 28, 8, 8] }),
          rect({ x: 0, y: 0, width: 358, height: 84, fill: '#0E0F0C99' }),
          rect({ x: 0, y: 214, width: 358, height: 140, fill: '#0E0F0CCC' }),
          eyebrow({ content: 'FLAGSHIP WORLD · 约 5 分钟', x: 18, y: 18, width: 240, color: '#E0C08A' }),
          text({ content: '三国秘境', x: 18, y: 234, width: 230, height: 44, size: 32, weight: 600, color: '#F5F0E7', family: 'Noto Serif SC' }),
          text({ content: '在乱世里，你会把什么留到最后？', x: 18, y: 282, width: 300, height: 24, size: 14, weight: 500, color: '#E3DDD1' }),
          frame({ x: 18, y: 316, width: 154, height: 28, fill: '#F3EDE3E8', cornerRadius: 10, children: [text({ content: '进入三国秘境', x: 12, y: 6, width: 122, height: 18, size: 12, weight: 700, color: '#1A1B18' })] }),
        ],
      }),
      frame({
        name: 'Home / Current Mystery Snapshot',
        x: 16,
        y: 432,
        width: 358,
        height: 104,
        fill: '#171814',
        cornerRadius: 18,
        stroke: stroke('#FFFFFF17', 1),
        children: [
          eyebrow({ content: '我的当前秘境', x: 16, y: 14, width: 180, color: C.gold }),
          text({ content: '你的画像正在变得清晰', x: 16, y: 38, width: 226, height: 28, size: 17, weight: 600, color: C.textOnDark }),
          text({ content: '长期判断反复出现 · 风险姿态仍在形成', x: 16, y: 72, width: 278, height: 20, size: 11, weight: 400, color: C.mutedDark }),
          text({ content: '69%', x: 290, y: 28, width: 52, height: 36, size: 26, weight: 600, color: C.gold, family: 'Noto Serif SC', align: 'right' }),
          rule({ x: 290, y: 70, width: 52, color: C.gold, height: 2 }),
        ],
      }),
      eyebrow({ content: '下一扇门', x: 20, y: 558, width: 150, color: C.mutedDark }),
      frame({
        name: 'Home / Next World',
        x: 16,
        y: 582,
        width: 358,
        height: 174,
        fill: '#171814',
        cornerRadius: 22,
        stroke: stroke('#FFFFFF17', 1),
        clip: true,
        children: [
          imageSlot({ id: 'asset-home-greek', name: 'Asset / Greek / Home Recommendation', x: 0, y: 0, width: 142, height: 174, cornerRadius: [22, 0, 0, 22] }),
          rect({ x: 116, y: 0, width: 28, height: 174, fill: '#17181488' }),
          eyebrow({ content: 'RECOMMENDED / WORLD 02', x: 160, y: 22, width: 176, color: C.greek }),
          text({ content: '希腊神话', x: 160, y: 50, width: 170, height: 34, size: 22, weight: 600, color: C.textOnDark, family: 'Noto Serif SC' }),
          text({ content: '众声之中，\n看看你如何守住自己的判断。', x: 160, y: 92, width: 174, height: 42, size: 12, weight: 400, color: C.mutedDark, lineHeight: 19 }),
          text({ content: '下一探索  ·  12 题', x: 160, y: 146, width: 170, height: 18, size: 10, weight: 600, color: C.greek, letterSpacing: 0.7 }),
        ],
      }),
      bottomNav({ light: true, active: '探索' }),
    ],
  });
}

function worldEntryScreen() {
  return screenFrame({
    id: 'screen-02-world-entry',
    name: '02 — World Entry',
    x: 470,
    fill: C.immersive,
    theme: 'Three Kingdoms',
    children: [
      imageSlot({ id: 'asset-entry-sanguo', name: 'Asset / Three Kingdoms / World Entry', x: 0, y: 0, width: 390, height: 430 }),
      rect({ x: 0, y: 0, width: 390, height: 112, fill: '#0C0D0BBB' }),
      rect({ x: 0, y: 288, width: 390, height: 162, fill: '#0C0D0BDD' }),
      text({ content: '返回', x: 20, y: 22, width: 58, height: 24, size: 12, weight: 600, color: C.textOnDark }),
      text({ content: '答案秘境', x: 120, y: 18, width: 150, height: 28, size: 18, weight: 600, color: C.textOnDark, family: 'Noto Serif SC', align: 'center' }),
      eyebrow({ content: 'WORLD 01 / THREE KINGDOMS', x: 20, y: 320, width: 260, color: '#E1BE80' }),
      text({ content: '三国秘境', x: 20, y: 348, width: 250, height: 50, size: 36, weight: 600, color: '#F5F0E7', family: 'Noto Serif SC' }),
      frame({
        name: 'World Entry / Product Detail Surface',
        x: 0,
        y: 400,
        width: 390,
        height: 444,
        fill: C.immersive,
        cornerRadius: [32, 32, 0, 0],
        children: [
          eyebrow({ content: '测试 · 乱世中的抉择', x: 20, y: 32, width: 220, color: C.sanguo }),
          text({ content: '当所有人都在等你决定，\n你会先守住什么？', x: 20, y: 66, width: 344, height: 92, size: 27, weight: 600, color: C.textOnDark, family: 'Noto Serif SC', lineHeight: 39 }),
          text({ content: '这不是历史知识问答。你将进入 14 个情境，\n观察自己如何取舍、组织与承担。', x: 20, y: 174, width: 344, height: 58, size: 13, weight: 400, color: C.mutedDark, lineHeight: 22 }),
          rule({ x: 20, y: 256, width: 350, color: C.hairlineDark }),
          text({ content: '约 5 分钟', x: 20, y: 276, width: 100, height: 24, size: 13, weight: 600, color: C.textOnDark }),
          text({ content: '14 题', x: 142, y: 276, width: 70, height: 24, size: 13, weight: 600, color: C.textOnDark }),
          text({ content: '可中断继续', x: 238, y: 276, width: 110, height: 24, size: 13, weight: 600, color: C.textOnDark }),
          primaryButton({ x: 20, y: 324, width: 350, label: '开始探索', dark: false, accent: C.sanguo, trailing: '进入' }),
          text({ content: '完成后获得基础身份，并可选择保存到我的秘境。', x: 20, y: 394, width: 350, height: 20, size: 10, weight: 400, color: C.mutedDark, align: 'center' }),
        ],
      }),
    ],
  });
}

function questionScreen() {
  return screenFrame({
    id: 'screen-03-question',
    name: '03 — Question',
    x: 940,
    fill: C.immersive,
    theme: 'Three Kingdoms',
    children: [
      imageSlot({ id: 'asset-question-sanguo', name: 'Asset / Three Kingdoms / Question Atmosphere', x: 0, y: 0, width: 390, height: 210 }),
      rect({ x: 0, y: 0, width: 390, height: 210, fill: '#0C0D0BCC' }),
      text({ content: '返回', x: 20, y: 22, width: 58, height: 24, size: 12, weight: 600, color: C.textOnDark }),
      text({ content: '三国秘境', x: 126, y: 20, width: 138, height: 24, size: 14, weight: 600, color: C.textOnDark, family: 'Noto Serif SC', align: 'center' }),
      text({ content: '07 / 14', x: 310, y: 22, width: 60, height: 20, size: 11, weight: 700, color: C.gold, align: 'right' }),
      rect({ x: 20, y: 62, width: 350, height: 2, fill: '#FFFFFF1C', cornerRadius: 1 }),
      rect({ x: 20, y: 62, width: 175, height: 2, fill: C.sanguo, cornerRadius: 1 }),
      eyebrow({ content: '城外 · 天色将明', x: 20, y: 96, width: 210, color: '#DEBA7C' }),
      text({ content: '主公问你：\n此刻最该先做什么？', x: 20, y: 126, width: 340, height: 82, size: 27, weight: 600, color: C.textOnDark, family: 'Noto Serif SC', lineHeight: 38 }),
      text({ content: '军情并不完整，城内也有人等待你的判断。', x: 20, y: 228, width: 350, height: 28, size: 13, weight: 400, color: C.mutedDark }),
      choice({ x: 20, y: 278, label: '先确认情报', body: '把未知变少，再安排下一步。', selected: false, index: 'A' }),
      choice({ x: 20, y: 364, label: '先稳住人心', body: '让所有人知道秩序仍然存在。', selected: true, index: 'B' }),
      choice({ x: 20, y: 450, label: '立刻抢占先机', body: '不等局势明朗，主动改变节奏。', selected: false, index: 'C' }),
      choice({ x: 20, y: 536, label: '保留退路', body: '为最坏的情况留下资源与空间。', selected: false, index: 'D' }),
      frame({ x: 20, y: 638, width: 350, height: 84, fill: '#171814', cornerRadius: 16, stroke: stroke('#FFFFFF14', 1), children: [
        eyebrow({ content: '已选择', x: 16, y: 14, width: 100, color: C.sanguo }),
        text({ content: '先稳住人心', x: 16, y: 38, width: 220, height: 28, size: 17, weight: 600, color: C.textOnDark }),
        text({ content: '可随时修改', x: 246, y: 42, width: 86, height: 20, size: 10, weight: 500, color: C.mutedDark, align: 'right' }),
      ] }),
      primaryButton({ x: 20, y: 746, width: 350, label: '确认这一选择', dark: false, accent: C.sanguo, trailing: '继续' }),
    ],
  });
}

function resultScreen() {
  return screenFrame({
    id: 'screen-04-result',
    name: '04 — Result Reveal',
    x: 1410,
    fill: C.immersive,
    theme: 'Three Kingdoms',
    children: [
      imageSlot({ id: 'asset-result-zhuge', name: 'Asset / Identity / Zhuge Liang / Result', x: 132, y: 0, width: 258, height: 486 }),
      rect({ x: 0, y: 0, width: 220, height: 486, fill: '#0C0D0BF2' }),
      rect({ x: 190, y: 0, width: 200, height: 486, fill: '#0C0D0B33' }),
      rect({ x: 0, y: 388, width: 390, height: 140, fill: '#0C0D0BEF' }),
      ...brand({ rightLabel: 'RESULT / 01' }),
      eyebrow({ content: '你的三国身份', x: 20, y: 88, width: 180, color: C.sanguo }),
      text({ content: '诸葛亮', x: 20, y: 116, width: 236, height: 70, size: 50, weight: 600, color: '#F5EFE5', family: 'Noto Serif SC' }),
      text({ content: '不是最先出手的人，\n却总在看更远的局。', x: 20, y: 194, width: 216, height: 56, size: 14, weight: 500, color: '#D7D0C5', family: 'Noto Serif SC', lineHeight: 25 }),
      text({ content: '87', x: 20, y: 278, width: 104, height: 76, size: 62, weight: 500, color: C.gold, family: 'Noto Serif SC' }),
      text({ content: '%\n契合度', x: 116, y: 300, width: 66, height: 52, size: 12, weight: 600, color: C.mutedDark, lineHeight: 21 }),
      rule({ x: 20, y: 366, width: 164, color: C.gold, height: 2 }),
      eyebrow({ content: 'IDENTITY TRACE / 本次人格痕迹', x: 20, y: 416, width: 260, color: C.gold }),
      frame({
        name: 'Result / Trait Ledger',
        x: 20,
        y: 448,
        width: 350,
        height: 106,
        fill: '#171814',
        cornerRadius: 18,
        stroke: stroke('#FFFFFF18', 1),
        children: [
          text({ content: '远见', x: 16, y: 16, width: 70, height: 24, size: 16, weight: 600, color: C.textOnDark, family: 'Noto Serif SC' }),
          text({ content: '克制', x: 100, y: 16, width: 70, height: 24, size: 16, weight: 600, color: C.textOnDark, family: 'Noto Serif SC' }),
          text({ content: '谋略', x: 184, y: 16, width: 70, height: 24, size: 16, weight: 600, color: C.textOnDark, family: 'Noto Serif SC' }),
          text({ content: '长期判断', x: 268, y: 16, width: 70, height: 24, size: 16, weight: 600, color: C.textOnDark, family: 'Noto Serif SC', align: 'right' }),
          rule({ x: 16, y: 50, width: 318, color: C.hairlineDark }),
          text({ content: '在信息不完整时，你更愿意先建立秩序，再寻找胜机。', x: 16, y: 65, width: 316, height: 26, size: 11, weight: 400, color: C.mutedDark, lineHeight: 18 }),
        ],
      }),
      frame({ x: 20, y: 578, width: 350, height: 76, fill: C.archive, cornerRadius: 18, children: [
        eyebrow({ content: '本次新发现', x: 16, y: 14, width: 120, color: C.sanguo }),
        text({ content: '高压情境下，你会先组织人，再组织资源。', x: 16, y: 38, width: 318, height: 24, size: 12, weight: 600, color: C.textOnLight }),
      ] }),
      primaryButton({ x: 20, y: 680, width: 350, label: '保存到我的秘境', dark: true, accent: C.sanguo, trailing: '保存' }),
      frame({ x: 20, y: 748, width: 170, height: 48, fill: '#FFFFFF00', cornerRadius: 16, stroke: stroke('#FFFFFF24', 1), children: [text({ content: '分享这个身份', x: 0, y: 14, width: 170, height: 22, size: 13, weight: 600, color: C.textOnDark, align: 'center' })] }),
      text({ content: '查看本次记录', x: 210, y: 762, width: 160, height: 20, size: 12, weight: 600, color: C.gold, align: 'right' }),
      text({ content: '这是你在目前这些回答中呈现出来的样子。', x: 20, y: 814, width: 350, height: 18, size: 9, weight: 400, color: C.mutedDark, align: 'center' }),
    ],
  });
}

function myMysteryScreen() {
  const evidenceLabel = ({ x, y, title, body, accent, align = 'left' }) => [
    eyebrow({ content: title, x, y, width: 138, color: accent, align }),
    text({ content: body, x, y: y + 20, width: 138, height: 22, size: 13, weight: 600, color: C.textOnLight, align }),
  ];
  return screenFrame({
    id: 'screen-05-my-mystery',
    name: '05 — My Mystery',
    x: 1880,
    fill: C.archive,
    theme: 'Core',
    children: [
      ...brand({ light: false, rightLabel: '2026 夏 / 阶段 01' }),
      eyebrow({ content: '我的秘境 / CURRENT STAGE', x: 20, y: 66, width: 230, color: C.sanguo }),
      text({ content: '此刻的我，\n像一位观局者', x: 20, y: 94, width: 350, height: 82, size: 29, weight: 600, color: C.textOnLight, family: 'Noto Serif SC', lineHeight: 39 }),
      text({ content: '不同世界正在一起拼出现在的你。', x: 20, y: 186, width: 320, height: 24, size: 12, weight: 400, color: C.mutedLight }),
      frame({
        name: 'My Mystery / Evidence Weave',
        x: 20,
        y: 226,
        width: 350,
        height: 196,
        fill: C.archiveSurface,
        cornerRadius: 24,
        stroke: stroke(C.hairlineLight, 1),
        children: [
          rule({ x: 174, y: 18, width: 1, height: 160, color: '#A89F901F' }),
          rule({ x: 138, y: 54, width: 74, color: '#A89F9040' }),
          rule({ x: 138, y: 132, width: 74, color: '#A89F9040' }),
          ellipse({ x: 142, y: 71, width: 66, height: 66, fill: '#1A1B18', stroke: stroke('#B8985C', 2) }),
          text({ content: '69%', x: 142, y: 87, width: 66, height: 30, size: 20, weight: 600, color: '#F4EEE5', family: 'Noto Serif SC', align: 'center' }),
          text({ content: '画像完整度', x: 138, y: 146, width: 74, height: 18, size: 9, weight: 600, color: C.mutedLight, align: 'center' }),
          ...evidenceLabel({ x: 16, y: 24, title: '三国 / 已确认', body: '长期判断', accent: C.sanguo }),
          ...evidenceLabel({ x: 196, y: 24, title: '希腊 / 已确认', body: '克制表达', accent: C.greek, align: 'right' }),
          ...evidenceLabel({ x: 16, y: 122, title: 'RPG / 形成中', body: '未知应对', accent: C.rpg }),
          ...evidenceLabel({ x: 196, y: 122, title: '仍待补全', body: '风险姿态', accent: '#9C735F', align: 'right' }),
        ],
      }),
      eyebrow({ content: '反复出现的特征', x: 20, y: 448, width: 180, color: C.mutedLight }),
      text({ content: '长期判断', x: 20, y: 472, width: 116, height: 28, size: 18, weight: 600, color: C.textOnLight, family: 'Noto Serif SC' }),
      text({ content: '克制行动', x: 142, y: 472, width: 104, height: 28, size: 18, weight: 600, color: C.textOnLight, family: 'Noto Serif SC' }),
      text({ content: '结构化谋略', x: 252, y: 472, width: 118, height: 28, size: 18, weight: 600, color: C.textOnLight, family: 'Noto Serif SC', align: 'right' }),
      rule({ x: 20, y: 512, width: 350, color: C.hairlineLight }),
      frame({ x: 20, y: 530, width: 168, height: 72, fill: '#00000000', children: [
        eyebrow({ content: '正在形成', x: 0, y: 0, width: 120, color: C.sanguo }),
        text({ content: '在压力下\n如何分配信任', x: 0, y: 26, width: 156, height: 44, size: 14, weight: 600, color: C.textOnLight, lineHeight: 21 }),
      ] }),
      frame({ x: 204, y: 530, width: 166, height: 72, fill: '#00000000', children: [
        eyebrow({ content: '尚不明确', x: 0, y: 0, width: 120, color: '#887E70' }),
        text({ content: '面对未知时\n你会冒多大风险', x: 0, y: 26, width: 166, height: 44, size: 14, weight: 600, color: C.textOnLight, lineHeight: 21 }),
      ] }),
      eyebrow({ content: '最近探索', x: 20, y: 616, width: 130, color: C.mutedLight }),
      frame({ x: 20, y: 638, width: 350, height: 58, fill: '#00000000', children: [
        rect({ x: 0, y: 4, width: 42, height: 42, fill: '#A94736', cornerRadius: 14 }),
        text({ content: '诸葛亮 · 87%', x: 56, y: 4, width: 170, height: 24, size: 14, weight: 700, color: C.textOnLight }),
        text({ content: '三国秘境 · 今天', x: 56, y: 31, width: 170, height: 20, size: 11, weight: 400, color: C.mutedLight }),
        text({ content: '本次新确认  +6%', x: 238, y: 16, width: 112, height: 20, size: 10, weight: 600, color: C.sanguo, align: 'right' }),
        rule({ x: 56, y: 52, width: 294, color: C.hairlineLight }),
      ] }),
      frame({
        name: 'My Mystery / Recommendation',
        x: 20,
        y: 704,
        width: 350,
        height: 66,
        fill: '#1A1B18',
        cornerRadius: 20,
        children: [
          eyebrow({ content: '下一次，用新世界补全画像', x: 16, y: 11, width: 220, color: C.rpg }),
          text({ content: '进入 RPG · 看看你如何面对未知', x: 16, y: 32, width: 278, height: 22, size: 13, weight: 600, color: C.textOnDark }),
          text({ content: '进入', x: 304, y: 33, width: 30, height: 20, size: 10, weight: 700, color: C.rpg, align: 'right' }),
        ],
      }),
      bottomNav({ light: false, active: '我的' }),
    ],
  });
}

function multiWorldScreen() {
  return screenFrame({
    id: 'screen-06-multi-world',
    name: '06 — Multi World',
    x: 2350,
    fill: C.immersive,
    theme: 'Core',
    children: [
      ...brand({ rightLabel: 'WORLD INDEX / 03' }),
      eyebrow({ content: '同一个入口系统，不同世界气候', x: 20, y: 70, width: 280, color: C.mutedDark }),
      text({ content: '世界正在打开', x: 20, y: 96, width: 300, height: 44, size: 30, weight: 600, color: C.textOnDark, family: 'Noto Serif SC' }),
      worldRow({ y: 156, assetId: 'asset-multi-sanguo', assetName: 'Asset / Three Kingdoms / Multi World', number: '01', title: '三国秘境', body: '在乱世中，看看你如何判断与承担。', meta: '14 题 · 约 5 分钟 · 主线', accent: C.sanguo, featured: true }),
      worldRow({ y: 336, assetId: 'asset-multi-greek', assetName: 'Asset / Greek / Multi World', number: '02', title: '希腊神话', body: '在众声里，看看你如何守住立场。', meta: '12 题 · 约 4 分钟 · 推荐', accent: C.greek }),
      worldRow({ y: 516, assetId: 'asset-multi-rpg', assetName: 'Asset / RPG / Multi World', number: '03', title: 'RPG 世界', body: '当地图未完成，你会选择怎样的路。', meta: '16 题 · 约 6 分钟 · 新世界', accent: C.rpg }),
      text({ content: '世界视觉、Accent 与微动效可以变化；导航、排版与操作保持一致。', x: 20, y: 704, width: 350, height: 36, size: 10, weight: 400, color: C.mutedDark, lineHeight: 17, align: 'center' }),
      bottomNav({ light: true, active: '探索' }),
    ],
  });
}

function shareResult() {
  return frame({
    id: 'screen-07-share-result',
    name: '07 — Share Result',
    x: 2820,
    y: 0,
    width: 1080,
    height: 1440,
    fill: C.immersive,
    clip: true,
    theme: 'Three Kingdoms',
    children: [
      imageSlot({ id: 'asset-share-zhuge', name: 'Asset / Identity / Zhuge Liang / Share', x: 366, y: 0, width: 714, height: 1120 }),
      rect({ x: 0, y: 0, width: 520, height: 1120, fill: '#0C0D0BF3' }),
      rect({ x: 420, y: 0, width: 660, height: 1120, fill: '#0C0D0B25' }),
      rect({ x: 0, y: 866, width: 1080, height: 276, fill: '#0C0D0BEF' }),
      text({ content: '答案秘境', x: 72, y: 70, width: 340, height: 58, size: 34, weight: 600, color: '#F4EEE5', family: 'Noto Serif SC', letterSpacing: 2 }),
      eyebrow({ content: '三国秘境 / 本次身份', x: 72, y: 190, width: 320, color: '#D0AB6A' }),
      text({ content: '诸葛亮', x: 72, y: 236, width: 520, height: 150, size: 104, weight: 600, color: '#F7F1E7', family: 'Noto Serif SC' }),
      text({ content: '87', x: 72, y: 430, width: 270, height: 178, size: 148, weight: 500, color: '#D0AB6A', family: 'Noto Serif SC' }),
      text({ content: '%\n契合度', x: 318, y: 490, width: 120, height: 98, size: 28, weight: 600, color: '#D8D1C5', lineHeight: 42 }),
      rule({ x: 72, y: 642, width: 340, color: C.gold, height: 3 }),
      text({ content: '远见  ·  克制  ·  谋略  ·  长期判断', x: 72, y: 688, width: 690, height: 48, size: 28, weight: 500, color: '#F0E9DE', family: 'Noto Serif SC' }),
      text({ content: '“你不急着赢下眼前，\n而是在为更远的局留下余地。”', x: 72, y: 790, width: 660, height: 130, size: 34, weight: 500, color: '#E1D9CD', family: 'Noto Serif SC', lineHeight: 56 }),
      frame({
        name: 'Share / Test Entry Area',
        x: 56,
        y: 1154,
        width: 968,
        height: 220,
        fill: C.archive,
        cornerRadius: 34,
        children: [
          eyebrow({ content: '你在三国里，会是谁？', x: 38, y: 36, width: 360, color: C.sanguo }),
          text({ content: '进入答案秘境，\n完成你的三国身份测试', x: 38, y: 74, width: 570, height: 92, size: 36, weight: 600, color: C.textOnLight, family: 'Noto Serif SC', lineHeight: 50 }),
          frame({ x: 724, y: 42, width: 196, height: 136, fill: '#1A1B18', cornerRadius: 28, children: [
            text({ content: '进入\n三国秘境', x: 0, y: 31, width: 196, height: 74, size: 24, weight: 700, color: C.textOnDark, family: 'Noto Serif SC', lineHeight: 34, align: 'center' }),
          ] }),
        ],
      }),
      text({ content: '分享卡为独立生成资产 · 测试入口由客户端运行时绑定', x: 56, y: 1390, width: 968, height: 24, size: 12, weight: 500, color: C.mutedDark, align: 'center', letterSpacing: 0.8 }),
    ],
  });
}

function swatch({ x, y, label, value, color, textColor = C.textOnLight }) {
  return frame({ x, y, width: 146, height: 108, fill: color, cornerRadius: 18, stroke: stroke('#00000012', 1), children: [
    text({ content: label, x: 14, y: 62, width: 118, height: 20, size: 11, weight: 700, color: textColor }),
    text({ content: value, x: 14, y: 84, width: 118, height: 16, size: 9, weight: 500, color: textColor, opacity: 0.72 }),
  ] });
}

function designSystemBoard() {
  return frame({
    id: 'board-08-design-system',
    name: '08 — Design System',
    x: 0,
    y: 1540,
    width: 1600,
    height: 1200,
    fill: '#ECE7DE',
    clip: true,
    theme: 'Core',
    children: [
      eyebrow({ content: 'GATE 1A-F1 / UNIQUE CANDIDATE', x: 72, y: 62, width: 360, color: '#A94736' }),
      text({ content: '回响门庭 / ECHO THRESHOLD', x: 72, y: 98, width: 920, height: 76, size: 50, weight: 600, color: '#191A17', family: 'Noto Serif SC' }),
      text({ content: 'Editorial Fantasy × Modern Game UI × Premium Digital Product', x: 74, y: 184, width: 840, height: 30, size: 16, weight: 500, color: '#676258' }),
      frame({ x: 1178, y: 58, width: 350, height: 140, fill: '#161714', cornerRadius: 26, children: [
        eyebrow({ content: 'BRAND', x: 24, y: 24, width: 90, color: '#B9985C' }),
        text({ content: '答案秘境', x: 24, y: 54, width: 240, height: 42, size: 28, weight: 600, color: '#F4EEE5', family: 'Noto Serif SC' }),
        text({ content: '文字品牌 · LOGO_GATE=DEFERRED', x: 24, y: 104, width: 286, height: 20, size: 10, weight: 500, color: '#AAA397' }),
      ] }),
      rule({ x: 72, y: 244, width: 1456, color: '#1A1B1820' }),

      eyebrow({ content: '01 / SEMANTIC COLORS', x: 72, y: 282, width: 260, color: '#A94736' }),
      swatch({ x: 72, y: 314, label: 'Immersive / BG', value: '#10110F', color: '#10110F', textColor: '#F4EEE5' }),
      swatch({ x: 232, y: 314, label: 'Immersive / Raised', value: '#242520', color: '#242520', textColor: '#F4EEE5' }),
      swatch({ x: 392, y: 314, label: 'Archive / BG', value: '#F1ECE3', color: '#F1ECE3', textColor: '#1B1C19' }),
      swatch({ x: 552, y: 314, label: 'Archive / Surface', value: '#F8F4EC', color: '#F8F4EC', textColor: '#1B1C19' }),
      swatch({ x: 712, y: 314, label: 'Old Gold / Core', value: '#B9985C', color: '#B9985C', textColor: '#171713' }),
      swatch({ x: 872, y: 314, label: 'Sanguo', value: '#A94736', color: '#A94736', textColor: '#FFF5ED' }),
      swatch({ x: 1032, y: 314, label: 'Greek', value: '#507A80', color: '#507A80', textColor: '#F5F1E9' }),
      swatch({ x: 1192, y: 314, label: 'RPG', value: '#727896', color: '#727896', textColor: '#F6F3EE' }),
      frame({ x: 1352, y: 314, width: 176, height: 108, fill: '#F8F4EC', cornerRadius: 18, stroke: stroke('#1A1B1814', 1), children: [
        eyebrow({ content: 'STATUS', x: 14, y: 13, width: 120, color: '#6F6A61' }),
        ...[['Success', '#5F7C68'], ['Warning', '#A3763C'], ['Error', '#A94E42'], ['Info', '#4B6D79']].flatMap(([label, color], index) => [rect({ x: 14, y: 39 + index * 16, width: 10, height: 10, fill: color, cornerRadius: 5 }), text({ content: label, x: 32, y: 36 + index * 16, width: 90, height: 16, size: 9, weight: 600, color: '#302F2B' })]),
      ] }),

      eyebrow({ content: '02 / TYPOGRAPHY', x: 72, y: 464, width: 220, color: '#A94736' }),
      frame({ x: 72, y: 498, width: 704, height: 276, fill: '#F8F4EC', cornerRadius: 24, stroke: stroke('#1A1B1812', 1), children: [
        text({ content: '答案秘境', x: 28, y: 24, width: 290, height: 48, size: 34, weight: 600, color: '#191A17', family: 'Noto Serif SC' }),
        eyebrow({ content: 'BRAND / 34 / 42 / SEMIBOLD', x: 350, y: 35, width: 300, color: '#7A746A' }),
        text({ content: '三国秘境', x: 28, y: 92, width: 240, height: 44, size: 30, weight: 600, color: '#191A17', family: 'Noto Serif SC' }),
        eyebrow({ content: 'WORLD DISPLAY / 30 / 40', x: 350, y: 102, width: 280, color: '#7A746A' }),
        text({ content: '此刻的我，像一位观局者', x: 28, y: 154, width: 330, height: 34, size: 22, weight: 700, color: '#191A17' }),
        eyebrow({ content: 'PAGE HEADING / 22 / 30', x: 420, y: 160, width: 230, color: '#7A746A' }),
        text({ content: '正文承载选择、解释与长期阅读，不靠巨大四字标题撑满页面。', x: 28, y: 208, width: 448, height: 44, size: 14, weight: 400, color: '#5F5B53', lineHeight: 22 }),
        text({ content: '69%', x: 542, y: 202, width: 104, height: 54, size: 38, weight: 600, color: '#A94736', family: 'Noto Serif SC', align: 'right' }),
      ] }),
      frame({ x: 800, y: 498, width: 334, height: 276, fill: '#171814', cornerRadius: 24, children: [
        eyebrow({ content: 'TYPE ROLES', x: 24, y: 22, width: 170, color: '#B9985C' }),
        text({ content: 'Brand\nWorld Display\nPage Heading\nSection Heading\nBody\nMetric\nCaption\nButton', x: 24, y: 56, width: 180, height: 194, size: 15, weight: 500, color: '#F3EDE4', lineHeight: 24 }),
        text({ content: 'Noto Serif SC\nNoto Serif SC\nNoto Sans SC\nNoto Sans SC\nNoto Sans SC\nNoto Serif SC\nNoto Sans SC\nNoto Sans SC', x: 170, y: 56, width: 140, height: 194, size: 11, weight: 500, color: '#A9A297', lineHeight: 24, align: 'right' }),
      ] }),
      frame({ x: 1158, y: 498, width: 370, height: 276, fill: '#F8F4EC', cornerRadius: 24, stroke: stroke('#1A1B1812', 1), children: [
        eyebrow({ content: 'FOUNDATIONS', x: 24, y: 22, width: 180, color: '#A94736' }),
        text({ content: 'Spacing\nRadius\nBorder\nShadow\nGrid\nBreakpoints\nZ-index', x: 24, y: 56, width: 130, height: 190, size: 12, weight: 700, color: '#36342F', lineHeight: 26 }),
        text({ content: '4 / 8 / 12 / 16 / 24 / 32\n8 / 16 / 22 / 32\nHairline 8–14%\nAmbient 0 20 50 / 30%\n4 col mobile / 12 desktop\n390 / 834 / 1440\n0 / 10 / 30 / 60 / 90', x: 148, y: 56, width: 196, height: 190, size: 11, weight: 500, color: '#686258', lineHeight: 26, align: 'right' }),
      ] }),

      eyebrow({ content: '03 / COMPONENTS & STATES', x: 72, y: 816, width: 290, color: '#A94736' }),
      frame({ x: 72, y: 850, width: 456, height: 276, fill: '#171814', cornerRadius: 24, children: [
        primaryButton({ x: 22, y: 24, width: 412, label: '开始探索', dark: false, accent: C.sanguo, trailing: '进入' }),
        choice({ x: 22, y: 98, width: 412, label: '先稳住人心', body: '选择状态保持同一结构，只改变强调。', selected: true, index: 'B' }),
        choice({ x: 22, y: 188, width: 412, label: '先确认情报', body: '默认状态不靠阴影制造层级。', selected: false, index: 'A' }),
      ] }),
      frame({ x: 552, y: 850, width: 438, height: 276, fill: '#F8F4EC', cornerRadius: 24, stroke: stroke('#1A1B1812', 1), children: [
        eyebrow({ content: 'TWO SURFACES / ONE PRODUCT', x: 24, y: 24, width: 300, color: '#A94736' }),
        frame({ x: 24, y: 60, width: 184, height: 178, fill: '#171814', cornerRadius: 20, children: [
          text({ content: 'Immersive', x: 16, y: 16, width: 130, height: 24, size: 15, weight: 700, color: '#F4EEE5' }),
          text({ content: '首页 Hero\n进入世界\n答题\n结果揭晓', x: 16, y: 52, width: 130, height: 104, size: 12, weight: 500, color: '#AAA397', lineHeight: 24 }),
        ] }),
        frame({ x: 226, y: 60, width: 188, height: 178, fill: '#EFE9DE', cornerRadius: 20, stroke: stroke('#1A1B1810', 1), children: [
          text({ content: 'Archive', x: 16, y: 16, width: 130, height: 24, size: 15, weight: 700, color: '#1B1C19' }),
          text({ content: '我的秘境\n长报告\n历史记录\n阶段画像', x: 16, y: 52, width: 130, height: 104, size: 12, weight: 500, color: '#6E685F', lineHeight: 24 }),
        ] }),
      ] }),
      frame({ x: 1014, y: 850, width: 514, height: 276, fill: '#171814', cornerRadius: 24, children: [
        eyebrow({ content: 'MOTION / RESULT REVEAL', x: 24, y: 22, width: 270, color: '#B9985C' }),
        text({ content: '0.0', x: 24, y: 68, width: 64, height: 24, size: 12, weight: 700, color: '#F4EEE5' }),
        text({ content: '计算收束', x: 102, y: 68, width: 130, height: 24, size: 12, weight: 600, color: '#AAA397' }),
        text({ content: '0.4', x: 24, y: 108, width: 64, height: 24, size: 12, weight: 700, color: '#F4EEE5' }),
        text({ content: '身份出现', x: 102, y: 108, width: 130, height: 24, size: 12, weight: 600, color: '#AAA397' }),
        text({ content: '1.4', x: 24, y: 148, width: 64, height: 24, size: 12, weight: 700, color: '#F4EEE5' }),
        text({ content: '结果形成', x: 102, y: 148, width: 130, height: 24, size: 12, weight: 600, color: '#AAA397' }),
        text({ content: '3.2', x: 24, y: 188, width: 64, height: 24, size: 12, weight: 700, color: '#F4EEE5' }),
        text({ content: '进入我的秘境', x: 102, y: 188, width: 160, height: 24, size: 12, weight: 600, color: '#AAA397' }),
        rule({ x: 288, y: 82, width: 186, color: '#FFFFFF1C', height: 4 }),
        rect({ x: 288, y: 82, width: 118, height: 4, fill: C.gold, cornerRadius: 2 }),
        text({ content: '520–680 ms\ncubic-bezier(.16,1,.3,1)\ntransform + opacity only', x: 288, y: 112, width: 186, height: 78, size: 11, weight: 500, color: '#C3BCB0', lineHeight: 22 }),
        frame({ x: 288, y: 202, width: 186, height: 42, fill: '#F1ECE3', cornerRadius: 13, children: [text({ content: 'Reduced motion: 0–120ms 淡入', x: 10, y: 12, width: 166, height: 18, size: 9, weight: 700, color: '#2E2D29', align: 'center' })] }),
      ] }),
      text({ content: 'Native variables + reusable components are embedded in the editable .fig source. World skins change only imagery, accent, texture and bounded motion.', x: 72, y: 1156, width: 1456, height: 24, size: 11, weight: 500, color: '#6F685E', align: 'center' }),
    ],
  });
}

const document = {
  version: '2.0',
  themes: {
    mode: ['Core', 'Three Kingdoms', 'Greek', 'RPG'],
  },
  variables: {
    '--color-immersive-bg': { type: 'color', value: '#10110F' },
    '--color-immersive-surface': { type: 'color', value: '#171814' },
    '--color-immersive-raised': { type: 'color', value: '#242520' },
    '--color-archive-bg': { type: 'color', value: '#F1ECE3' },
    '--color-archive-surface': { type: 'color', value: '#F8F4EC' },
    '--color-text-on-dark': { type: 'color', value: '#F4EEE5' },
    '--color-text-on-light': { type: 'color', value: '#1B1C19' },
    '--color-muted-on-dark': { type: 'color', value: '#AAA397' },
    '--color-muted-on-light': { type: 'color', value: '#6E685F' },
    '--color-hairline-dark': { type: 'color', value: '#FFFFFF1F' },
    '--color-hairline-light': { type: 'color', value: '#1A1B181F' },
    '--color-accent-gold': { type: 'color', value: '#B9985C' },
    '--color-success': { type: 'color', value: '#5F7C68' },
    '--color-warning': { type: 'color', value: '#A3763C' },
    '--color-error': { type: 'color', value: '#A94E42' },
    '--color-info': { type: 'color', value: '#4B6D79' },
    '--world-sanguo-accent': { type: 'color', value: '#A94736' },
    '--world-greek-accent': { type: 'color', value: '#507A80' },
    '--world-rpg-accent': { type: 'color', value: '#727896' },
    '--font-brand': { type: 'string', value: 'Noto Serif SC' },
    '--font-world-display': { type: 'string', value: 'Noto Serif SC' },
    '--font-ui': { type: 'string', value: 'Noto Sans SC' },
    '--type-brand': { type: 'number', value: 20 },
    '--type-world-display': { type: 'number', value: 32 },
    '--type-page-heading': { type: 'number', value: 27 },
    '--type-section': { type: 'number', value: 15 },
    '--type-body': { type: 'number', value: 14 },
    '--type-caption': { type: 'number', value: 10 },
    '--type-button': { type: 'number', value: 16 },
    '--space-1': { type: 'number', value: 4 },
    '--space-2': { type: 'number', value: 8 },
    '--space-3': { type: 'number', value: 12 },
    '--space-4': { type: 'number', value: 16 },
    '--space-5': { type: 'number', value: 20 },
    '--space-6': { type: 'number', value: 24 },
    '--space-8': { type: 'number', value: 32 },
    '--radius-sm': { type: 'number', value: 8 },
    '--radius-md': { type: 'number', value: 16 },
    '--radius-lg': { type: 'number', value: 22 },
    '--radius-threshold': { type: 'number', value: 32 },
    '--border-hairline': { type: 'number', value: 1 },
    '--shadow-ambient': { type: 'string', value: '0 20 50 rgba(0,0,0,.30)' },
    '--grid-mobile-columns': { type: 'number', value: 4 },
    '--grid-desktop-columns': { type: 'number', value: 12 },
    '--grid-gutter': { type: 'number', value: 16 },
    '--breakpoint-mobile': { type: 'number', value: 390 },
    '--breakpoint-tablet': { type: 'number', value: 834 },
    '--breakpoint-desktop': { type: 'number', value: 1440 },
    '--motion-micro': { type: 'number', value: 140 },
    '--motion-flow': { type: 'number', value: 320 },
    '--motion-brand': { type: 'number', value: 620 },
    '--ease-standard': { type: 'string', value: 'cubic-bezier(.22,.8,.2,1)' },
    '--ease-expressive': { type: 'string', value: 'cubic-bezier(.16,1,.3,1)' },
    '--z-base': { type: 'number', value: 0 },
    '--z-nav': { type: 'number', value: 10 },
    '--z-overlay': { type: 'number', value: 30 },
    '--z-modal': { type: 'number', value: 60 },
    '--z-toast': { type: 'number', value: 90 },
  },
  children: [
    homeScreen(),
    worldEntryScreen(),
    questionScreen(),
    resultScreen(),
    myMysteryScreen(),
    multiWorldScreen(),
    shareResult(),
    designSystemBoard(),
  ],
};

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
