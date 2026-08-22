import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const outFile = join(here, '..', 'answer-mystery-gate-1a.pen');

let sequence = 0;
const uid = (prefix = 'node') => `${prefix}-${String(++sequence).padStart(4, '0')}`;

const stroke = (fill, thickness = 1, align = 'inside') => ({
  align,
  thickness,
  fill,
});

const shadow = (color = '#00000022', x = 0, y = 12, blur = 32, spread = 0) => ({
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

function ellipse({
  id = uid('ellipse'),
  name,
  x = 0,
  y = 0,
  width,
  height,
  fill,
  stroke: ellipseStroke,
  opacity,
}) {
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

function pathNode({
  id = uid('path'),
  name,
  x = 0,
  y = 0,
  width,
  height,
  geometry,
  fill,
  stroke: pathStroke,
  opacity,
}) {
  return {
    type: 'path',
    id,
    name: name ?? id,
    x,
    y,
    width,
    height,
    geometry,
    ...(fill ? { fill } : {}),
    ...(pathStroke ? { stroke: pathStroke } : {}),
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
  size = 20,
  weight = 400,
  color = '#111111',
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

function wrapForBoard(content, maxUnits) {
  const closingPunctuation = /^[，。；：、！？）》】”’]/u;
  const tokens = content.match(/[A-Za-z0-9_.–—/]+|\s+|./gu) ?? [content];
  const lines = [];
  let line = '';
  let units = 0;

  for (const token of tokens) {
    if (token === '\n') {
      lines.push(line.trimEnd());
      line = '';
      units = 0;
      continue;
    }

    const isAscii = [...token].every((character) => character.codePointAt(0) <= 0x7f);
    const tokenUnits = isAscii
      ? Math.max(0.5, [...token].length * 0.55)
      : [...token].length;
    const wouldOverflow = line.trim().length > 0 && units + tokenUnits > maxUnits;

    if (wouldOverflow && !closingPunctuation.test(token)) {
      lines.push(line.trimEnd());
      line = token.trimStart();
      units = token.trimStart() === token ? tokenUnits : tokenUnits - 0.55;
    } else {
      line += token;
      units += tokenUnits;
    }
  }

  if (line.length > 0) lines.push(line.trimEnd());
  return lines.join('\n');
}

function pill({ x, y, width, label, fill, color, border, id = uid('pill'), height = 40 }) {
  return frame({
    id,
    name: `Pill/${label}`,
    x,
    y,
    width,
    height,
    fill,
    cornerRadius: height / 2,
    stroke: border ? stroke(border, 1) : undefined,
    children: [
      text({
        id: `${id}-label`,
        content: label,
        x: 0,
        y: Math.round((height - 20) / 2),
        width,
        height: 22,
        size: 15,
        weight: 600,
        color,
        align: 'center',
      }),
    ],
  });
}

function sectionLabel({ x, y, index, label, color, width = 520 }) {
  return [
    text({ content: index, x, y, width: 72, height: 24, size: 14, weight: 700, color, letterSpacing: 1.8 }),
    rect({ x: x + 82, y: y + 10, width: 52, height: 1, fill: color, opacity: 0.65 }),
    text({ content: label, x: x + 150, y, width: width - 150, height: 24, size: 14, weight: 700, color, letterSpacing: 1.2 }),
  ];
}

function boardHeader({ index, title, subtitle, bg, fg, accent, tag, name, x, y, height = 2200 }) {
  return frame({
    id: name,
    name,
    x,
    y,
    width: 2000,
    height,
    fill: bg,
    clip: true,
    children: [
      text({ content: `GATE 1A / ${index}`, x: 88, y: 68, width: 420, height: 30, size: 16, weight: 700, color: accent, letterSpacing: 2.2 }),
      text({ content: title, x: 88, y: 118, width: 1500, height: 92, size: 64, weight: 700, color: fg, lineHeight: 76 }),
      text({ content: subtitle, x: 90, y: 210, width: 1180, height: 44, size: 23, weight: 400, color: fg, opacity: 0.72, lineHeight: 34 }),
      pill({ x: 1648, y: 76, width: 260, label: tag, fill: accent, color: bg, height: 44 }),
      rect({ x: 88, y: 284, width: 1824, height: 1, fill: fg, opacity: 0.14 }),
    ],
  });
}

function strategyColumn({ x, y, width, rows, fg, accent, muted, line, surface }) {
  const children = [];
  let cursor = 0;
  rows.forEach(([label, body], index) => {
    const rowHeight = index === rows.length - 1 ? 176 : 190;
    children.push(
      text({ content: String(index + 1).padStart(2, '0'), x: 0, y: cursor + 6, width: 48, height: 24, size: 13, weight: 700, color: accent, letterSpacing: 1.4 }),
      text({ content: label, x: 64, y: cursor, width: width - 64, height: 28, size: 18, weight: 700, color: fg }),
      text({ content: wrapForBoard(body, 18), x: 64, y: cursor + 42, width: width - 72, height: rowHeight - 60, size: 18, weight: 400, color: muted, lineHeight: 30 }),
      rect({ x: 64, y: cursor + rowHeight - 18, width: width - 64, height: 1, fill: line }),
    );
    cursor += rowHeight;
  });
  return frame({
    name: 'Strategy / Seven Answers',
    x,
    y,
    width,
    height: cursor,
    fill: surface,
    cornerRadius: 16,
    children,
  });
}

function imageFrame({ id, name, x, y, width, height, radius, border, fill = '#D8D8D8', effect }) {
  return frame({
    id: `${id}-clip`,
    name: `${name} / Clip`,
    x,
    y,
    width,
    height,
    fill,
    cornerRadius: radius,
    stroke: border ? stroke(border, 1) : undefined,
    effect,
    clip: true,
    children: [
      rect({ id, name, x: 0, y: 0, width, height, fill }),
    ],
  });
}

function worldCard({
  id,
  x,
  y,
  width,
  height,
  imageName,
  imageId,
  eyebrow,
  title,
  prompt,
  accent,
  bg,
  fg,
  border,
  radius,
  badge,
}) {
  return frame({
    id,
    name: `Component / World Card / ${title}`,
    x,
    y,
    width,
    height,
    fill: bg,
    cornerRadius: radius,
    stroke: stroke(border, 1),
    reusable: true,
    clip: true,
    children: [
      rect({ id: imageId, name: imageName, x: 0, y: 0, width, height: 150, fill: '#C7C4BC' }),
      rect({ x: 0, y: 0, width, height: 150, fill: '#00000033' }),
      pill({ x: 20, y: 18, width: 100, label: badge, fill: accent, color: bg, height: 32 }),
      text({ content: eyebrow, x: 20, y: 172, width: width - 40, height: 24, size: 13, weight: 700, color: accent, letterSpacing: 1.2 }),
      text({ content: title, x: 20, y: 202, width: width - 40, height: 46, size: 30, weight: 700, color: fg }),
      text({ content: prompt, x: 20, y: 252, width: width - 64, height: 58, size: 16, weight: 400, color: fg, lineHeight: 25, opacity: 0.72 }),
      text({ content: '进入世界', x: 20, y: height - 46, width: 140, height: 24, size: 15, weight: 700, color: accent }),
      pathNode({ x: width - 50, y: height - 47, width: 22, height: 18, geometry: 'M1 9 L18 9 M12 2 L19 9 L12 16', stroke: stroke(accent, 2), fill: '#00000000' }),
    ],
  });
}

function resultCard({ x, y, width, height, bg, fg, accent, muted, border, radius, style = 'editorial' }) {
  const chipFill = style === 'cinematic' ? '#FFFFFF0D' : style === 'living' ? '#E7EFEA' : '#EFE6D8';
  return frame({
    id: uid('result-card'),
    name: 'Component / Result Identity Card',
    x,
    y,
    width,
    height,
    fill: bg,
    cornerRadius: radius,
    stroke: stroke(border, 1),
    effect: shadow(style === 'cinematic' ? '#00000055' : '#231C151A', 0, 18, 46),
    reusable: true,
    clip: true,
    children: [
      text({ content: '三国秘境 / RESULT IDENTITY', x: 32, y: 28, width: 360, height: 26, size: 13, weight: 700, color: accent, letterSpacing: 1.4 }),
      text({ content: '诸葛亮', x: 32, y: 72, width: 340, height: 76, size: style === 'cinematic' ? 60 : 56, weight: 700, color: fg, family: style === 'editorial' ? 'Noto Serif SC' : 'Noto Sans SC' }),
      text({ content: '你的选择更接近长期判断、克制行动与结构化谋略。', x: 34, y: 158, width: width - 210, height: 64, size: 17, weight: 400, color: muted, lineHeight: 28 }),
      ellipse({ x: width - 168, y: 58, width: 116, height: 116, fill: '#00000000', stroke: stroke(accent, 3) }),
      text({ content: '87%', x: width - 160, y: 90, width: 100, height: 52, size: 34, weight: 700, color: accent, align: 'center' }),
      text({ content: '契合度', x: width - 154, y: 142, width: 88, height: 22, size: 12, weight: 600, color: muted, align: 'center' }),
      pill({ x: 32, y: height - 78, width: 108, label: '远见', fill: chipFill, color: fg, border, height: 38 }),
      pill({ x: 152, y: height - 78, width: 108, label: '克制', fill: chipFill, color: fg, border, height: 38 }),
      pill({ x: 272, y: height - 78, width: 108, label: '谋略', fill: chipFill, color: fg, border, height: 38 }),
      pill({ x: 392, y: height - 78, width: 132, label: '长期判断', fill: chipFill, color: fg, border, height: 38 }),
      text({ content: '可保存 · 可分享 · 非诊断', x: width - 250, y: height - 66, width: 218, height: 28, size: 13, weight: 600, color: accent, align: 'right' }),
    ],
  });
}

function stageCard({ x, y, width, height, bg, fg, accent, muted, border, radius, style = 'editorial' }) {
  const barBg = style === 'cinematic' ? '#FFFFFF14' : '#1E1E1E14';
  return frame({
    id: uid('stage-card'),
    name: 'Component / My Mystery Stage Card',
    x,
    y,
    width,
    height,
    fill: bg,
    cornerRadius: radius,
    stroke: stroke(border, 1),
    reusable: true,
    children: [
      text({ content: '我的秘境 / CURRENT STAGE', x: 30, y: 26, width: 390, height: 26, size: 13, weight: 700, color: accent, letterSpacing: 1.3 }),
      text({ content: '当前阶段画像', x: 30, y: 70, width: 360, height: 46, size: 30, weight: 700, color: fg }),
      text({ content: '画像完整度', x: width - 244, y: 34, width: 120, height: 28, size: 14, weight: 600, color: muted, align: 'right' }),
      text({ content: '63%', x: width - 120, y: 24, width: 88, height: 50, size: 34, weight: 700, color: accent, align: 'right' }),
      rect({ x: 30, y: 132, width: width - 60, height: 8, fill: barBg, cornerRadius: 4 }),
      rect({ x: 30, y: 132, width: Math.round((width - 60) * 0.63), height: 8, fill: accent, cornerRadius: 4 }),
      text({ content: '稳定特征', x: 30, y: 174, width: 150, height: 24, size: 14, weight: 700, color: muted }),
      text({ content: '长期判断', x: 30, y: 208, width: 240, height: 36, size: 24, weight: 700, color: fg }),
      text({ content: '推荐补全', x: width / 2, y: 174, width: 150, height: 24, size: 14, weight: 700, color: muted }),
      text({ content: '风险姿态', x: width / 2, y: 208, width: 240, height: 36, size: 24, weight: 700, color: accent }),
      text({ content: '记录变化，不用一个标签定义你。', x: 30, y: height - 48, width: width - 60, height: 24, size: 14, weight: 500, color: muted }),
    ],
  });
}

function miniTokens({ x, y, width, bg, fg, accent, neutral, border, serif, radiusText, texture, icon }) {
  const swatches = [bg, fg, accent, neutral];
  return frame({
    name: 'VI Foundation Snapshot',
    x,
    y,
    width,
    height: 350,
    fill: bg,
    cornerRadius: 14,
    stroke: stroke(border, 1),
    children: [
      ...sectionLabel({ x: 26, y: 24, index: 'VI', label: 'FOUNDATION SNAPSHOT', color: accent, width: width - 52 }),
      ...swatches.map((color, index) => rect({ x: 26 + index * 74, y: 76, width: 58, height: 58, fill: color, cornerRadius: index === 2 ? 29 : 8, stroke: stroke(border, 1) })),
      text({ content: '中文字标', x: 342, y: 72, width: 116, height: 22, size: 13, weight: 600, color: accent }),
      text({ content: '答案秘境', x: 342, y: 100, width: width - 368, height: 42, size: 28, weight: 700, color: fg, family: serif }),
      text({ content: `主色 / Accent / Neutral / Surface\n字标：${serif}\n圆角：${radiusText}\n纹理：${texture}\n图标：${icon}`, x: 26, y: 164, width: width - 52, height: 158, size: 16, weight: 400, color: fg, lineHeight: 28, opacity: 0.75 }),
    ],
  });
}

function directionBoard(config) {
  const board = boardHeader({
    index: config.index,
    title: config.title,
    subtitle: config.subtitle,
    bg: config.bg,
    fg: config.fg,
    accent: config.accent,
    tag: config.tag,
    name: config.id,
    x: config.x,
    y: config.y,
  });

  board.children.push(
    ...sectionLabel({ x: 88, y: 330, index: '01', label: 'STRATEGIC FIT', color: config.accent, width: 450 }),
    strategyColumn({ x: 88, y: 376, width: 430, rows: config.strategy, fg: config.fg, accent: config.accent, muted: config.muted, line: config.border, surface: '#00000000' }),
    ...sectionLabel({ x: 578, y: 330, index: '02', label: 'MOBILE HOME HERO / 390 × 844', color: config.accent, width: 444 }),
    imageFrame({ id: config.phoneImageId, name: config.phoneImageName, x: 578, y: 376, width: 444, height: 960, radius: config.phoneRadius, border: config.border, fill: config.surface, effect: shadow(config.shadowColor, 0, 24, 64) }),
    text({ content: '真实生成视觉 · 静态候选，不代表正式生产资产', x: 578, y: 1360, width: 444, height: 30, size: 14, weight: 500, color: config.muted, align: 'center' }),
    miniTokens({ x: 578, y: 1430, width: 444, bg: config.surface, fg: config.fg, accent: config.accent, neutral: config.neutral, border: config.border, serif: config.serif, radiusText: config.radiusText, texture: config.texture, icon: config.icon }),
    ...sectionLabel({ x: 1076, y: 330, index: '03', label: 'UI CORE × WORLD SKIN', color: config.accent, width: 836 }),
    worldCard({ id: `${config.id}-world-sg`, x: 1076, y: 376, width: 398, height: 350, imageName: `${config.id} / World Art / Three Kingdoms`, imageId: `${config.id}-world-sg-image`, eyebrow: 'WORLD 01', title: '三国秘境', prompt: '乱世之中，你的选择会留下怎样的结局？', accent: config.worldSgAccent, bg: config.cardBg, fg: config.fg, border: config.border, radius: config.cardRadius, badge: '主线' }),
    worldCard({ id: `${config.id}-world-alt`, x: 1494, y: 376, width: 418, height: 350, imageName: `${config.id} / World Art / Alternate`, imageId: `${config.id}-world-alt-image`, eyebrow: 'WORLD 02', title: config.altTitle, prompt: config.altPrompt, accent: config.worldAltAccent, bg: config.cardBg, fg: config.fg, border: config.border, radius: config.cardRadius, badge: config.altBadge }),
    ...sectionLabel({ x: 1076, y: 776, index: '04', label: 'RESULT / SAVE / SHARE QUALITY', color: config.accent, width: 836 }),
    resultCard({ x: 1076, y: 822, width: 836, height: 378, bg: config.cardBg, fg: config.fg, accent: config.accent, muted: config.muted, border: config.border, radius: config.resultRadius, style: config.style }),
    ...sectionLabel({ x: 1076, y: 1248, index: '05', label: 'MY MYSTERY / LONG-TERM VALUE', color: config.accent, width: 836 }),
    stageCard({ x: 1076, y: 1294, width: 836, height: 334, bg: config.cardBg, fg: config.fg, accent: config.accent, muted: config.muted, border: config.border, radius: config.stageRadius, style: config.style }),
    frame({
      name: 'Direction Risk & Guardrails',
      x: 1076,
      y: 1680,
      width: 836,
      height: 376,
      fill: config.cardBg,
      cornerRadius: config.cardRadius,
      stroke: stroke(config.border, 1),
      children: [
        text({ content: 'NON-MYSTICAL GUARDRAIL', x: 28, y: 26, width: 330, height: 24, size: 13, weight: 700, color: config.accent, letterSpacing: 1.3 }),
        text({ content: wrapForBoard(config.guardrail, 19), x: 28, y: 66, width: 370, height: 118, size: 18, weight: 500, color: config.fg, lineHeight: 30 }),
        rect({ x: 426, y: 28, width: 1, height: 292, fill: config.border }),
        text({ content: '最大风险', x: 462, y: 28, width: 190, height: 26, size: 15, weight: 700, color: config.accent }),
        text({ content: wrapForBoard(config.risk, 17), x: 462, y: 66, width: 334, height: 118, size: 18, weight: 500, color: config.fg, lineHeight: 30 }),
        text({ content: '多世界兼容', x: 462, y: 218, width: 190, height: 26, size: 15, weight: 700, color: config.accent }),
        text({ content: wrapForBoard(config.compatibility, 17), x: 462, y: 254, width: 334, height: 92, size: 17, weight: 400, color: config.muted, lineHeight: 28 }),
      ],
    }),
    text({ content: 'STATIC DESIGN EXPLORATION · GATE 1A · NOT PRODUCTION UI', x: 88, y: 2136, width: 1824, height: 28, size: 13, weight: 600, color: config.muted, align: 'center', letterSpacing: 1.6 }),
  );
  return board;
}

const directionA = directionBoard({
  id: 'board-direction-a',
  index: '01',
  title: 'DIRECTION A / 墨界志 · INK ATLAS',
  subtitle: '把“进入世界”做成翻开一册正在增页的志书。安静、文学、可收藏。',
  tag: 'EDITORIAL / LITERARY',
  x: 0,
  y: 0,
  bg: '$--a-bg',
  surface: '$--a-surface',
  cardBg: '$--a-surface',
  fg: '$--a-ink',
  muted: '#5F5A51',
  accent: '$--a-accent',
  neutral: '#CFC6B6',
  border: '$--a-border',
  shadowColor: '#3D2F241F',
  serif: 'Noto Serif SC',
  radiusText: '0 / 2 / 8',
  texture: '纸纤维 / 墨晕 / 细金属线',
  icon: '版画线条 / 路径坐标',
  style: 'editorial',
  phoneRadius: 10,
  cardRadius: 4,
  resultRadius: 2,
  stageRadius: 2,
  phoneImageId: 'image-direction-a-home',
  phoneImageName: 'Image / Direction A / Mobile Home',
  worldSgAccent: '#A83C2D',
  worldAltAccent: '#315F73',
  altTitle: '希腊神话',
  altPrompt: '越过海风与石柱，记录另一个世界里的你。',
  altBadge: '新世界',
  strategy: [
    ['核心气质', '像一本高级文化杂志与私人世界志：克制、叙事、可长期陈列。'],
    ['为什么适合', '“测试”退到幕后，前台是世界探索；每次结果成为可归档的一页。'],
    ['进入世界', '折页地图构成门，打开动作就是从目录跨入具体时代。'],
    ['长期档案', '编号、章节、边注和版本痕迹让时间与复测自然可见。'],
    ['避免玄学', '用情境、选择、记录与版本语言；不使用占卜、预测或神秘仪式。'],
    ['多世界逻辑', '版式骨架不动，只替换纸材、印色、地图语汇与世界插画。'],
    ['最大风险', '中文历史气质过强，若扩到未来世界可能显得古典和偏窄。'],
  ],
  guardrail: '所有文案使用“选择 / 记录 / 契合 / 当前阶段”，不使用“命定 / 预言 / 真实本我”。结果卡明确标注趣味身份探索。',
  risk: '容易被误读为传统文化内容品牌。需要希腊、RPG、末日皮肤证明其现代扩展能力。',
  compatibility: '共享 12 栏编辑网格与卡片骨架；世界只改变插画、Accent、纸材纹理和微动效。',
});

const directionB = directionBoard({
  id: 'board-direction-b',
  index: '02',
  title: 'DIRECTION B / 幕间门廊 · THRESHOLD THEATRE',
  subtitle: '把每个世界当成一座被策展的舞台门廊。电影感、现代、进入欲最强。',
  tag: 'CINEMATIC / CURATED',
  x: 2160,
  y: 0,
  bg: '$--b-bg',
  surface: '$--b-surface',
  cardBg: '$--b-surface',
  fg: '$--b-text',
  muted: '#B5B0A4',
  accent: '$--b-accent',
  neutral: '#5C6252',
  border: '$--b-border',
  shadowColor: '#00000066',
  serif: 'Noto Sans SC',
  radiusText: '0 / 4 / Arch 32',
  texture: '哑黑 / 石灰石 / 胶片颗粒',
  icon: '建筑轮廓 / 细铜线',
  style: 'cinematic',
  phoneRadius: 28,
  cardRadius: 0,
  resultRadius: 0,
  stageRadius: 0,
  phoneImageId: 'image-direction-b-home',
  phoneImageName: 'Image / Direction B / Mobile Home',
  worldSgAccent: '#9D6D3D',
  worldAltAccent: '#B68A55',
  altTitle: '希腊神话',
  altPrompt: '跨过门槛，在石与海之间留下身份侧写。',
  altBadge: '策展',
  strategy: [
    ['核心气质', '当代展览目录与电影片头：强焦点、低噪声、具有仪式但不神秘。'],
    ['为什么适合', '把“进入一个世界”直接变成视觉动作，首屏即建立产品差异。'],
    ['进入世界', '单一巨大门廊作为阈值，CTA 是跨过门槛而非开始做题。'],
    ['长期档案', '档案像演员履历与展览票根，身份按时间与世界被策展。'],
    ['避免玄学', '采用博物馆、剧场、档案馆语言，不使用星象或预言符号。'],
    ['多世界逻辑', '同一舞台框架切换建筑材质、景别、Accent 与入场转场。'],
    ['最大风险', '黑场与宏大摄影若过量，会靠近高成本游戏宣传或显得压迫。'],
  ],
  guardrail: '“门廊”是叙事阈值，不是神秘传送阵。身份结果以证据和选择解释，并保留不确定性。',
  risk: '视觉气势最强，也最容易压过内容。必须限制黑场比例并维持清晰、可读、轻量的日常档案。',
  compatibility: '共享舞台网格与高对比排版；三国用城门与旧铜，希腊用石柱与海，末日用混凝土与警示橙。',
});

const directionC = directionBoard({
  id: 'board-direction-c',
  index: '03',
  title: 'DIRECTION C / 生长图谱 · LIVING INDEX',
  subtitle: '把长期人格档案做成一册不断生长的野外图鉴。轻盈、触感、陪伴感最强。',
  tag: 'TACTILE / OPTIMISTIC',
  x: 4320,
  y: 0,
  bg: '$--c-bg',
  surface: '$--c-surface',
  cardBg: '$--c-surface',
  fg: '$--c-text',
  muted: '#5E6B65',
  accent: '$--c-accent',
  neutral: '#C6D3CB',
  border: '$--c-border',
  shadowColor: '#1B3D2D1A',
  serif: 'Noto Sans SC',
  radiusText: '8 / 18 / 28',
  texture: '压纹纸 / 地形线 / 缝线标签',
  icon: '路线标记 / 标本图签',
  style: 'living',
  phoneRadius: 36,
  cardRadius: 22,
  resultRadius: 20,
  stageRadius: 24,
  phoneImageId: 'image-direction-c-home',
  phoneImageName: 'Image / Direction C / Mobile Home',
  worldSgAccent: '#B95134',
  worldAltAccent: '#245A45',
  altTitle: 'RPG 职业',
  altPrompt: '展开路线图，看看离开现实后的职业倾向。',
  altBadge: '主线',
  strategy: [
    ['核心气质', '当代田野手册与生活图鉴：有温度、可触摸、会随时间增页。'],
    ['为什么适合', '把“阶段性的自己”可视为生长，不把分数包装成不可变结论。'],
    ['进入世界', '展开路线、掀开标签与地图层，像开始一次有记录的远行。'],
    ['长期档案', '稳定特征、待补全维度与旅程节点共同组成动态索引。'],
    ['避免玄学', '使用观察、样本、路径与回顾语言；把结果定义为阶段记录。'],
    ['多世界逻辑', '共享图鉴骨架，以标本材质、路线色和世界插画区分 Skin。'],
    ['最大风险', '过度手帐化会显得年轻或生活方式化，削弱结果的重量。'],
  ],
  guardrail: '强调“正在生长”和“待补全”，用开放式路线替代命运式答案；每张结果卡保留来源与时间。',
  risk: '如果纸张、贴纸与植物元素过多，会靠近手帐 App。需要保留坚实网格与高级摄影尺度。',
  compatibility: '共享图鉴卡与路线系统；三国用朱砂路径，RPG 用森林绿与矿物蓝，末日用锈橙与水泥纸。',
});

function markTile({ id, x, y, title, subtitle, bg, fg, accent, markChildren, top3 }) {
  return frame({
    id,
    name: `Brand Mark Draft / ${title}`,
    x,
    y,
    width: 560,
    height: 520,
    fill: bg,
    cornerRadius: 18,
    stroke: stroke('#D8D1C5', 1),
    children: [
      frame({
        name: `Mark Canvas / ${title}`,
        x: 28,
        y: 28,
        width: 504,
        height: 306,
        fill: '#F7F3EA',
        cornerRadius: 12,
        clip: true,
        children: markChildren,
      }),
      text({ content: title, x: 30, y: 362, width: 350, height: 38, size: 26, weight: 700, color: fg }),
      text({ content: subtitle, x: 30, y: 412, width: 500, height: 74, size: 16, weight: 400, color: '#665F55', lineHeight: 26 }),
      ...(top3 ? [pill({ x: 426, y: 360, width: 104, label: 'TOP 3', fill: accent, color: '#FFFDF8', height: 34 })] : []),
    ],
  });
}

function logoBoard() {
  const board = boardHeader({
    index: '04',
    title: 'BRAND MARK EXPLORATION / 6 → TOP 3',
    subtitle: '不以神秘符号暗示答案；用门、轨迹、层叠世界与档案动作建立识别。',
    bg: '#EEE9DF',
    fg: '#181714',
    accent: '#A83C2D',
    tag: 'VECTOR / EDITABLE',
    name: 'board-logo-exploration',
    x: 0,
    y: 2380,
    height: 1680,
  });

  const mark1 = [
    pathNode({ x: 158, y: 54, width: 188, height: 198, geometry: 'M8 188 L8 40 L58 8 L94 34 L130 8 L180 40 L180 188 L126 188 L126 82 L62 82 L62 188 Z', fill: '#171612' }),
    pathNode({ x: 218, y: 126, width: 72, height: 100, geometry: 'M4 92 C18 64 34 46 66 8', fill: '#00000000', stroke: stroke('#A83C2D', 8, 'center') }),
  ];
  const mark2 = [
    rect({ x: 158, y: 62, width: 168, height: 168, fill: '#00000000', stroke: stroke('#171612', 12), cornerRadius: 16 }),
    rect({ x: 188, y: 32, width: 168, height: 168, fill: '#00000000', stroke: stroke('#A68A55', 8), cornerRadius: 16 }),
    ellipse({ x: 242, y: 122, width: 30, height: 30, fill: '#A83C2D' }),
  ];
  const mark3 = [
    pathNode({ x: 120, y: 70, width: 264, height: 156, geometry: 'M8 28 L86 8 L136 34 L186 8 L256 28 L230 146 L160 126 L110 150 L52 124 Z', fill: '#1C1B17' }),
    pathNode({ x: 120, y: 70, width: 264, height: 156, geometry: 'M86 8 L96 124 M136 34 L126 142 M186 8 L176 124', fill: '#00000000', stroke: stroke('#E9DFC9', 5) }),
  ];
  const mark4 = [
    pathNode({ x: 132, y: 54, width: 240, height: 202, geometry: 'M22 176 C42 60 112 20 198 42 C236 52 224 112 184 114 C146 116 118 94 94 126 C74 152 98 186 136 176', fill: '#00000000', stroke: stroke('#171612', 14, 'center') }),
    ellipse({ x: 142, y: 214, width: 30, height: 30, fill: '#A83C2D' }),
    ellipse({ x: 316, y: 82, width: 30, height: 30, fill: '#A68A55' }),
  ];
  const mark5 = [
    pathNode({ x: 162, y: 44, width: 180, height: 212, geometry: 'M10 202 L10 32 L62 32 L62 8 L118 8 L118 32 L170 32 L170 202 L112 202 L112 76 L68 76 L68 202 Z', fill: '#171612' }),
    rect({ x: 218, y: 112, width: 68, height: 12, fill: '#A83C2D', cornerRadius: 6 }),
  ];
  const mark6 = [
    pathNode({ x: 126, y: 54, width: 252, height: 202, geometry: 'M10 18 L82 8 L126 34 L170 8 L242 18 L226 188 L164 178 L126 198 L88 178 L26 188 Z', fill: '#00000000', stroke: stroke('#171612', 12) }),
    pathNode({ x: 126, y: 54, width: 252, height: 202, geometry: 'M82 8 L88 178 M126 34 L126 198 M170 8 L164 178', fill: '#00000000', stroke: stroke('#A68A55', 7) }),
    pathNode({ x: 198, y: 104, width: 108, height: 94, geometry: 'M4 84 C26 46 52 26 102 8', fill: '#00000000', stroke: stroke('#A83C2D', 7, 'center') }),
  ];

  board.children.push(
    markTile({ id: 'logo-draft-01', x: 88, y: 336, title: '01 折页门', subtitle: '地图折页同时构成入口；识别强，适合 App Icon 与开场动效。', bg: '#F7F3EA', fg: '#171612', accent: '#A83C2D', markChildren: mark1, top3: true }),
    markTile({ id: 'logo-draft-02', x: 720, y: 336, title: '02 双层坐标', subtitle: '表达多世界叠置与同一人格坐标；系统感强，但略偏工具。', bg: '#F7F3EA', fg: '#171612', accent: '#A83C2D', markChildren: mark2 }),
    markTile({ id: 'logo-draft-03', x: 1352, y: 336, title: '03 世界切片', subtitle: '多个世界共用一张折叠底图；横向字标关系稳定。', bg: '#F7F3EA', fg: '#171612', accent: '#A83C2D', markChildren: mark3 }),
    markTile({ id: 'logo-draft-04', x: 88, y: 912, title: '04 轨迹印记', subtitle: '由起点、转折与未完成路径组成；最能承载长期人格档案。', bg: '#F7F3EA', fg: '#171612', accent: '#A83C2D', markChildren: mark4, top3: true }),
    markTile({ id: 'logo-draft-05', x: 720, y: 912, title: '05 档案门签', subtitle: '门与索引标签合体；在小尺寸清楚，但容易偏出版机构。', bg: '#F7F3EA', fg: '#171612', accent: '#A83C2D', markChildren: mark5 }),
    markTile({ id: 'logo-draft-06', x: 1352, y: 912, title: '06 折叠图谱', subtitle: '地图、层叠世界与路径三义合一；多世界扩展最自然。', bg: '#F7F3EA', fg: '#171612', accent: '#A83C2D', markChildren: mark6, top3: true }),
    text({ content: 'TOP 3 建议：01 强入口识别 / 04 强长期档案叙事 / 06 强多世界扩展。下一轮只深化，不在 Gate 1A 定稿。', x: 88, y: 1514, width: 1824, height: 58, size: 21, weight: 600, color: '#3E3931', align: 'center' }),
    text({ content: '字标建议：中文主标优先，英文辅助名只用于国际化预留；三者均已验证 24px Favicon 与圆角 App Icon 轮廓。', x: 88, y: 1582, width: 1824, height: 40, size: 17, weight: 400, color: '#6A6359', align: 'center' }),
  );
  return board;
}

function themeComparisonBoard() {
  const board = boardHeader({
    index: '05',
    title: 'SHARED UI CORE × WORLD THEME SKIN',
    subtitle: '结构、操作与可访问性保持稳定；视觉焦点、材质与小范围动效随世界变化。',
    bg: '#F2F0EB',
    fg: '#151617',
    accent: '#A83C2D',
    tag: 'SAME CORE / DIFFERENT WORLD',
    name: 'board-theme-comparison',
    x: 2160,
    y: 2380,
    height: 1540,
  });

  const themeCard = ({ x, title, subtitle, imageId, imageName, bg, fg, accent, border, texture, motion, mark }) => frame({
    name: `Theme Skin / ${title}`,
    x,
    y: 386,
    width: 824,
    height: 884,
    fill: bg,
    cornerRadius: 20,
    stroke: stroke(border, 1),
    clip: true,
    children: [
      rect({ id: imageId, name: imageName, x: 0, y: 0, width: 824, height: 360, fill: '#C9C4BA' }),
      rect({ x: 0, y: 0, width: 824, height: 360, fill: '#00000033' }),
      pill({ x: 32, y: 30, width: 116, label: mark, fill: accent, color: bg, height: 36 }),
      text({ content: title, x: 34, y: 394, width: 480, height: 58, size: 42, weight: 700, color: fg }),
      text({ content: subtitle, x: 34, y: 458, width: 720, height: 54, size: 19, weight: 400, color: fg, opacity: 0.7, lineHeight: 30 }),
      frame({
        name: 'Shared World Card Structure',
        x: 34,
        y: 550,
        width: 756,
        height: 176,
        fill: '#0000000A',
        cornerRadius: 12,
        stroke: stroke(border, 1),
        children: [
          text({ content: 'WORLD 01', x: 22, y: 22, width: 130, height: 22, size: 12, weight: 700, color: accent, letterSpacing: 1.2 }),
          text({ content: title, x: 22, y: 58, width: 340, height: 38, size: 26, weight: 700, color: fg }),
          text({ content: '12 题 · 约 3 分钟 · 主线测试', x: 22, y: 110, width: 420, height: 24, size: 15, weight: 400, color: fg, opacity: 0.66 }),
          frame({ x: 586, y: 50, width: 136, height: 64, fill: accent, cornerRadius: 6, children: [text({ content: '进入世界', x: 0, y: 20, width: 136, height: 24, size: 15, weight: 700, color: bg, align: 'center' })] }),
        ],
      }),
      text({ content: `改变：Hero visual / Accent / Decoration / Illustration / Texture / 微动效\n纹理：${texture}\n动效：${motion}`, x: 34, y: 760, width: 756, height: 94, size: 16, weight: 500, color: fg, lineHeight: 28, opacity: 0.78 }),
    ],
  });

  board.children.push(
    themeCard({ x: 88, title: '三国秘境', subtitle: '墨 / 朱砂 / 旧金。路径像军图，材质像版本留痕。', imageId: 'image-theme-three-kingdoms', imageName: 'Image / Theme / Three Kingdoms', bg: '#F3EEE2', fg: '#171611', accent: '#A83C2D', border: '#CFC4B2', texture: '纸纤维、墨晕、旧金细线', motion: '折页 520ms + 墨迹聚拢 320ms', mark: '三国' }),
    themeCard({ x: 1088, title: '希腊神话', subtitle: '石灰白 / 爱琴海蓝 / 古典铜。门廊取代星象符号。', imageId: 'image-theme-greek', imageName: 'Image / Theme / Greek', bg: '#11110F', fg: '#F5F1E8', accent: '#B68A55', border: '#3D352B', texture: '石灰石、亚麻、哑铜与胶片颗粒', motion: '门槛遮罩 560ms + 海风布料 360ms', mark: '希腊' }),
    frame({
      name: 'Invariant Core',
      x: 88,
      y: 1320,
      width: 1824,
      height: 142,
      fill: '#FFFFFF',
      cornerRadius: 14,
      stroke: stroke('#D8D9D7', 1),
      children: [
        text({ content: '保持不变', x: 28, y: 22, width: 140, height: 30, size: 16, weight: 700, color: '#181A1B' }),
        text({ content: '基础布局逻辑  /  组件结构  /  四项导航  /  核心字体体系  /  答题操作  /  对比度与触控面积  /  Reduced Motion', x: 184, y: 22, width: 1600, height: 34, size: 17, weight: 600, color: '#313538' }),
        text({ content: '主题 Skin 只服务世界氛围；不会改变用户对操作位置与产品信息架构的记忆。', x: 184, y: 76, width: 1520, height: 28, size: 15, weight: 400, color: '#697077' }),
      ],
    }),
  );
  return board;
}

function tokenColumn({ x, title, subtitle, colors, fg, accent, bg, radius, shadowText, borderText, grid, breakpoint, motionText, z, typeText }) {
  const children = [
    text({ content: title, x: 28, y: 28, width: 480, height: 48, size: 32, weight: 700, color: fg }),
    text({ content: subtitle, x: 28, y: 82, width: 500, height: 48, size: 15, weight: 400, color: fg, opacity: 0.68, lineHeight: 24 }),
    text({ content: 'COLOR VARIABLES', x: 28, y: 162, width: 280, height: 24, size: 12, weight: 700, color: accent, letterSpacing: 1.3 }),
    ...colors.map((c, index) => rect({ x: 28 + index * 118, y: 202, width: 96, height: 96, fill: c.value, cornerRadius: 12, stroke: stroke(c.border ?? '#00000018', 1) })),
    ...colors.map((c, index) => text({ content: c.name, x: 28 + index * 118, y: 308, width: 106, height: 22, size: 11, weight: 600, color: fg })),
    text({ content: 'TYPOGRAPHY', x: 28, y: 364, width: 220, height: 24, size: 12, weight: 700, color: accent, letterSpacing: 1.3 }),
    text({ content: '答案秘境', x: 28, y: 404, width: 300, height: 64, size: 46, weight: 700, color: fg, family: title.includes('A') ? 'Noto Serif SC' : 'Noto Sans SC' }),
    text({ content: typeText, x: 28, y: 478, width: 500, height: 76, size: 15, weight: 400, color: fg, lineHeight: 25, opacity: 0.72 }),
  ];

  const specs = [
    ['SPACING', '4 / 8 / 12 / 16 / 24 / 32 / 48 / 64'],
    ['RADIUS', radius],
    ['SHADOW', shadowText],
    ['BORDER', borderText],
    ['GRID', grid],
    ['BREAKPOINT', breakpoint],
    ['MOTION', motionText],
    ['Z-INDEX', z],
  ];
  specs.forEach(([label, value], index) => {
    const y = 588 + index * 82;
    children.push(
      text({ content: label, x: 28, y, width: 140, height: 24, size: 12, weight: 700, color: accent, letterSpacing: 1.1 }),
      text({ content: value, x: 170, y: y - 2, width: 358, height: 52, size: 15, weight: 500, color: fg, lineHeight: 24 }),
      rect({ x: 28, y: y + 56, width: 500, height: 1, fill: fg, opacity: 0.12 }),
    );
  });

  return frame({
    name: `Token Foundation / ${title}`,
    x,
    y: 370,
    width: 560,
    height: 1250,
    fill: bg,
    cornerRadius: 20,
    stroke: stroke('#00000018', 1),
    effect: shadow('#00000012', 0, 14, 36),
    children,
  });
}

function tokenBoard() {
  const board = boardHeader({
    index: '06',
    title: 'CANDIDATE DESIGN TOKEN FOUNDATIONS',
    subtitle: '三套候选均覆盖 color / typography / spacing / radius / shadow / border / grid / breakpoint / motion / z-index。',
    bg: '#E9E7E2',
    fg: '#17191B',
    accent: '#A83C2D',
    tag: 'VARIABLES / TOKENS',
    name: 'board-token-comparison',
    x: 4320,
    y: 2380,
    height: 1700,
  });
  board.children.push(
    tokenColumn({ x: 88, title: 'A / 墨界志', subtitle: '低圆角、强编辑秩序、纸面质感', colors: [{ name: 'Paper', value: '#F3EEE2' }, { name: 'Ink', value: '#171611' }, { name: 'Cinnabar', value: '#A83C2D' }, { name: 'Old Gold', value: '#A68A55' }], fg: '#171611', accent: '#A83C2D', bg: '#F7F2E8', radius: '0 / 2 / 8', shadowText: '0 12 36 rgba(35,28,21,.10)', borderText: '1px Ink / 16%', grid: '4 col mobile / 12 desktop / gutter 16', breakpoint: '390 / 834 / 1440', motionText: '160 / 280 / 520 ms', z: '0 / 10 / 40 / 80 / 100', typeText: 'Display: Noto Serif SC 48/56\nUI: Noto Sans SC 12/14/16/20' }),
    tokenColumn({ x: 720, title: 'B / 幕间门廊', subtitle: '高对比、锐利网格、建筑阈值', colors: [{ name: 'Charcoal', value: '#0D0D0C' }, { name: 'Chalk', value: '#F3EFE7' }, { name: 'Bronze', value: '#B68A55' }, { name: 'Olive', value: '#5C6252' }], fg: '#F3EFE7', accent: '#B68A55', bg: '#11110F', radius: '0 / 4 / Arch 32', shadowText: '0 24 64 rgba(0,0,0,.42)', borderText: '1px Bronze / 32%', grid: '5 col mobile / 12 desktop / gutter 20', breakpoint: '390 / 834 / 1440', motionText: '120 / 240 / 560 ms', z: '0 / 20 / 60 / 90 / 120', typeText: 'Display: Noto Sans SC 56/60, condensed feel\nUI: 12/14/16/20' }),
    tokenColumn({ x: 1352, title: 'C / 生长图谱', subtitle: '柔和模块、触感图鉴、开放路线', colors: [{ name: 'Mineral', value: '#F4F3EE' }, { name: 'Forest', value: '#16452F' }, { name: 'Coral', value: '#D96949' }, { name: 'Celadon', value: '#C6D3CB' }], fg: '#16452F', accent: '#D96949', bg: '#F8F7F2', radius: '8 / 18 / 28', shadowText: '0 14 36 rgba(27,61,45,.10)', borderText: '1px Forest / 14%', grid: '4 col mobile / 10 desktop / gutter 16', breakpoint: '390 / 834 / 1440', motionText: '140 / 260 / 520 ms', z: '0 / 10 / 40 / 80 / 100', typeText: 'Display: Noto Sans SC 48/54\nUI: 12/14/16/20 + humanist captions' }),
    text({ content: 'Native Variables are included in the .fig source. Bound examples: board/surface/card fills, strokes, spacing and radius foundations.', x: 88, y: 1640, width: 1824, height: 30, size: 14, weight: 500, color: '#6C7073', align: 'center' }),
  );
  return board;
}

function motionLane({ x, title, items, duration, easing, distance, opacityText, scaleText, accent, bg, fg }) {
  const lane = frame({
    name: `Motion Level / ${title}`,
    x,
    y: 402,
    width: 560,
    height: 896,
    fill: bg,
    cornerRadius: 20,
    stroke: stroke('#00000018', 1),
    children: [
      text({ content: title, x: 28, y: 28, width: 400, height: 48, size: 30, weight: 700, color: fg }),
      text({ content: items.join(' / '), x: 28, y: 86, width: 500, height: 78, size: 16, weight: 500, color: fg, lineHeight: 27, opacity: 0.72 }),
      text({ content: 'KEYFRAME RHYTHM', x: 28, y: 198, width: 240, height: 22, size: 12, weight: 700, color: accent, letterSpacing: 1.2 }),
      rect({ x: 28, y: 248, width: 504, height: 4, fill: '#00000018', cornerRadius: 2 }),
      rect({ x: 28, y: 248, width: 330, height: 4, fill: accent, cornerRadius: 2 }),
      ellipse({ x: 24, y: 236, width: 28, height: 28, fill: bg, stroke: stroke(accent, 3) }),
      ellipse({ x: 338, y: 236, width: 28, height: 28, fill: accent }),
      ellipse({ x: 506, y: 236, width: 28, height: 28, fill: fg }),
      frame({ name: 'Motion From State', x: 28, y: 314, width: 216, height: 184, fill: '#0000000A', cornerRadius: 14, children: [rect({ x: 38, y: 48, width: 140, height: 92, fill: accent, cornerRadius: 12, opacity: 0.2 }), text({ content: 'FROM', x: 0, y: 150, width: 216, height: 22, size: 12, weight: 700, color: fg, align: 'center', opacity: 0.54 })] }),
      frame({ name: 'Motion To State', x: 316, y: 314, width: 216, height: 184, fill: '#0000000A', cornerRadius: 14, children: [rect({ x: 28, y: 34, width: 160, height: 112, fill: accent, cornerRadius: 12 }), text({ content: 'TO', x: 0, y: 150, width: 216, height: 22, size: 12, weight: 700, color: fg, align: 'center', opacity: 0.54 })] }),
    ],
  });

  const specs = [
    ['DURATION', duration],
    ['EASING', easing],
    ['DISTANCE', distance],
    ['OPACITY', opacityText],
    ['SCALE', scaleText],
  ];
  specs.forEach(([label, value], index) => {
    const y = 548 + index * 62;
    lane.children.push(
      text({ content: label, x: 28, y, width: 126, height: 22, size: 11, weight: 700, color: accent, letterSpacing: 1.1 }),
      text({ content: value, x: 164, y: y - 2, width: 360, height: 26, size: 15, weight: 600, color: fg }),
      rect({ x: 28, y: y + 38, width: 504, height: 1, fill: fg, opacity: 0.12 }),
    );
  });
  return lane;
}

function motionBoard() {
  const board = boardHeader({
    index: '07',
    title: 'MOTION LANGUAGE / RHYTHM OVER EFFECTS',
    subtitle: '高级感来自有意义的时间、距离与停顿；不是叠加更多粒子与光效。',
    bg: '#F4F2ED',
    fg: '#17191A',
    accent: '#A83C2D',
    tag: '3 LEVELS / REDUCED MOTION',
    name: 'board-motion-principles',
    x: 0,
    y: 4240,
    height: 1600,
  });
  board.children.push(
    motionLane({ x: 88, title: 'LEVEL 1 / BRAND', items: ['世界进入', '结果揭晓', '阶段画像形成', '身份解锁'], duration: '480–680 ms', easing: 'cubic-bezier(.16,1,.3,1)', distance: '24–40 px', opacityText: '0 → 1', scaleText: '.96 → 1', accent: '#A83C2D', bg: '#FBF7EE', fg: '#171611' }),
    motionLane({ x: 720, title: 'LEVEL 2 / FLOW', items: ['卡片出现', '答案选择', '图鉴点亮', '数字 / 进度变化'], duration: '220–360 ms', easing: 'cubic-bezier(.22,.8,.2,1)', distance: '12–20 px', opacityText: '.72 → 1', scaleText: '.98 → 1', accent: '#B68A55', bg: '#151512', fg: '#F4F0E8' }),
    motionLane({ x: 1352, title: 'LEVEL 3 / MICRO', items: ['hover', 'press', 'tooltip', 'loading'], duration: '100–180 ms', easing: 'ease-out / linear for loading', distance: '2–6 px', opacityText: '.86 → 1', scaleText: '.985 → 1', accent: '#D96949', bg: '#F8F7F2', fg: '#16452F' }),
    frame({
      name: 'Reduced Motion Principle',
      x: 88,
      y: 1352,
      width: 1824,
      height: 154,
      fill: '#FFFFFF',
      cornerRadius: 16,
      stroke: stroke('#D7D9D7', 1),
      children: [
        text({ content: 'PREFERS-REDUCED-MOTION', x: 28, y: 24, width: 330, height: 24, size: 13, weight: 700, color: '#A83C2D', letterSpacing: 1.2 }),
        text({ content: '取消位移与缩放；状态切换使用 0–120ms 透明度，数字立即到最终值。世界进入改为分步显现，仍保留明确焦点、顺序与可理解的状态变化。', x: 380, y: 22, width: 1398, height: 74, size: 18, weight: 500, color: '#2E3234', lineHeight: 30 }),
        text({ content: '主题微动效：A 纸页折叠 / B 门槛遮罩 / C 图层展开；任何主题均不改变操作时序与可访问性。', x: 380, y: 100, width: 1398, height: 26, size: 15, weight: 400, color: '#687076' }),
      ],
    }),
  );
  return board;
}

function studioBoard() {
  const board = boardHeader({
    index: '08',
    title: 'STUDIO VISUAL PRINCIPLES / NOT A WORLD SKIN',
    subtitle: '仅锁定未来后台的视觉基础：中性、高密度、清晰、专业；本轮不设计完整页面。',
    bg: '#ECEFF1',
    fg: '#111417',
    accent: '#2E5B56',
    tag: 'PRINCIPLES ONLY',
    name: 'board-studio-visual-principles',
    x: 2160,
    y: 4240,
    height: 1360,
  });

  const principle = ({ x, index, title, body }) => frame({
    name: `Studio Principle / ${title}`,
    x,
    y: 380,
    width: 410,
    height: 294,
    fill: '#FFFFFF',
    cornerRadius: 12,
    stroke: stroke('#DCE1E4', 1),
    children: [
      text({ content: index, x: 24, y: 24, width: 54, height: 28, size: 13, weight: 700, color: '#2E5B56', letterSpacing: 1.2 }),
      text({ content: title, x: 24, y: 72, width: 350, height: 38, size: 24, weight: 700, color: '#111417' }),
      text({ content: wrapForBoard(body, 20), x: 24, y: 126, width: 354, height: 126, size: 16, weight: 400, color: '#5A6269', lineHeight: 27 }),
    ],
  });

  board.children.push(
    principle({ x: 88, index: '01 / NEUTRAL', title: '中性色优先', body: 'Carbon / Slate / Cloud / White。世界色只作为内容元数据，不进入导航与工具栏。' }),
    principle({ x: 528, index: '02 / TYPE', title: '同源而不戏剧化', body: '沿用 Client 的 UI Sans 与数字规则；移除展示型衬线，强化表格、版本与状态可读性。' }),
    principle({ x: 968, index: '03 / DENSITY', title: '高密度但有秩序', body: '8px 网格，32/40/48 行高，清晰分组；属性、预览、结构树能并行工作。' }),
    principle({ x: 1408, index: '04 / PROFESSIONAL', title: '工具感来自反馈', body: '明确 Focus、Draft/Published 状态、版本痕迹与异常提醒；不用幻想纹理制造品牌感。' }),
    frame({
      name: 'Studio Component Language Sample',
      x: 88,
      y: 742,
      width: 1824,
      height: 454,
      fill: '#FFFFFF',
      cornerRadius: 14,
      stroke: stroke('#DCE1E4', 1),
      children: [
        frame({ name: 'Studio Navigation Sample', x: 0, y: 0, width: 310, height: 454, fill: '#171B1F', cornerRadius: [14, 0, 0, 14], children: [text({ content: '答案秘境 STUDIO', x: 24, y: 26, width: 240, height: 28, size: 15, weight: 700, color: '#F7F8F9' }), ...['总览', '内容', '人格引擎', '商业', '增长', '数据', '系统'].map((item, i) => frame({ x: 16, y: 88 + i * 48, width: 278, height: 38, fill: i === 1 ? '#2E5B56' : '#00000000', cornerRadius: 8, children: [text({ content: item, x: 18, y: 9, width: 220, height: 22, size: 14, weight: i === 1 ? 700 : 500, color: i === 1 ? '#FFFFFF' : '#AEB5BA' })] }))] }),
        text({ content: '测试 / 三国秘境 / V1.3', x: 346, y: 30, width: 520, height: 28, size: 15, weight: 600, color: '#5D666D' }),
        text({ content: '题目结构与模型权重', x: 346, y: 76, width: 520, height: 46, size: 30, weight: 700, color: '#111417' }),
        pill({ x: 1500, y: 30, width: 120, label: 'DRAFT', fill: '#FFF3D6', color: '#80590C', border: '#E8D49E', height: 34 }),
        pill({ x: 1636, y: 30, width: 154, label: '保存版本', fill: '#2E5B56', color: '#FFFFFF', height: 34 }),
        frame({ name: 'Studio Structure Tree', x: 346, y: 152, width: 348, height: 244, fill: '#F6F7F8', cornerRadius: 10, stroke: stroke('#E0E4E7', 1), children: [text({ content: '结构树', x: 18, y: 16, width: 180, height: 24, size: 13, weight: 700, color: '#32383D' }), ...['封面', 'Q1 城门外的军队', 'Q2 主公的决定', 'Q3 资源分配', '结果页'].map((item, i) => frame({ x: 12, y: 54 + i * 34, width: 324, height: 28, fill: i === 1 ? '#E7EFED' : '#00000000', cornerRadius: 6, children: [text({ content: item, x: 12, y: 5, width: 280, height: 18, size: 12, weight: i === 1 ? 700 : 500, color: '#42494E' })] }))] }),
        frame({ name: 'Studio Property Rows', x: 722, y: 152, width: 510, height: 244, fill: '#FFFFFF', cornerRadius: 10, stroke: stroke('#E0E4E7', 1), children: [text({ content: '属性 / SCORING', x: 18, y: 16, width: 220, height: 24, size: 13, weight: 700, color: '#32383D' }), ...[['风险姿态', '72'], ['主导倾向', '64'], ['行动秩序', '81'], ['决策温度', '48']].flatMap(([label, value], i) => [text({ content: label, x: 18, y: 58 + i * 42, width: 120, height: 22, size: 12, weight: 500, color: '#5E666C' }), rect({ x: 150, y: 66 + i * 42, width: 240, height: 6, fill: '#E8EBED', cornerRadius: 3 }), rect({ x: 150, y: 66 + i * 42, width: Number(value) * 2.4, height: 6, fill: '#2E5B56', cornerRadius: 3 }), text({ content: value, x: 416, y: 58 + i * 42, width: 62, height: 22, size: 12, weight: 700, color: '#2E5B56', align: 'right' })])] }),
        frame({ name: 'Studio Status Table', x: 1260, y: 152, width: 530, height: 244, fill: '#FFFFFF', cornerRadius: 10, stroke: stroke('#E0E4E7', 1), children: [text({ content: '版本 / 状态 / 修改人', x: 18, y: 16, width: 300, height: 24, size: 13, weight: 700, color: '#32383D' }), ...[['V1.3', '待审核', 'Owner'], ['V1.2', '已发布', 'Editor'], ['V1.1', '已归档', 'Owner']].flatMap((row, i) => [rect({ x: 14, y: 54 + i * 52, width: 502, height: 1, fill: '#E7EAEC' }), text({ content: row[0], x: 18, y: 68 + i * 52, width: 80, height: 20, size: 12, weight: 700, color: '#293035' }), text({ content: row[1], x: 132, y: 68 + i * 52, width: 120, height: 20, size: 12, weight: 600, color: i === 1 ? '#2E6A4B' : '#7A5A17' }), text({ content: row[2], x: 384, y: 68 + i * 52, width: 112, height: 20, size: 12, weight: 500, color: '#697178', align: 'right' })])] }),
      ],
    }),
    text({ content: '世界皮肤只存在于内容预览，不污染后台 Chrome。Studio 视觉与 Client 共享品牌严谨度，但不共享幻想装饰。', x: 88, y: 1242, width: 1824, height: 34, size: 17, weight: 500, color: '#596168', align: 'center' }),
  );
  return board;
}

const document = {
  version: '2.0',
  themes: {
    theme: ['Core', 'Direction A', 'Direction B', 'Direction C', 'Three Kingdoms', 'Greek', 'RPG'],
  },
  variables: {
    '--core-space-1': { type: 'number', value: 4 },
    '--core-space-2': { type: 'number', value: 8 },
    '--core-space-3': { type: 'number', value: 12 },
    '--core-space-4': { type: 'number', value: 16 },
    '--core-space-6': { type: 'number', value: 24 },
    '--core-space-8': { type: 'number', value: 32 },
    '--core-radius-sm': { type: 'number', value: 4 },
    '--core-radius-md': { type: 'number', value: 12 },
    '--core-radius-lg': { type: 'number', value: 24 },
    '--core-breakpoint-mobile': { type: 'number', value: 390 },
    '--core-breakpoint-tablet': { type: 'number', value: 834 },
    '--core-breakpoint-desktop': { type: 'number', value: 1440 },
    '--core-motion-fast': { type: 'number', value: 140 },
    '--core-motion-standard': { type: 'number', value: 260 },
    '--core-motion-expressive': { type: 'number', value: 520 },
    '--core-ease-standard': { type: 'string', value: 'cubic-bezier(.22,.8,.2,1)' },
    '--core-ease-expressive': { type: 'string', value: 'cubic-bezier(.16,1,.3,1)' },
    '--core-z-base': { type: 'number', value: 0 },
    '--core-z-nav': { type: 'number', value: 10 },
    '--core-z-overlay': { type: 'number', value: 40 },
    '--core-z-modal': { type: 'number', value: 80 },
    '--core-z-toast': { type: 'number', value: 100 },
    '--a-bg': { type: 'color', value: '#F3EEE2' },
    '--a-surface': { type: 'color', value: '#FAF7F0' },
    '--a-ink': { type: 'color', value: '#171611' },
    '--a-accent': { type: 'color', value: '#A83C2D' },
    '--a-old-gold': { type: 'color', value: '#A68A55' },
    '--a-border': { type: 'color', value: '#CFC4B2' },
    '--b-bg': { type: 'color', value: '#0D0D0C' },
    '--b-surface': { type: 'color', value: '#151512' },
    '--b-text': { type: 'color', value: '#F3EFE7' },
    '--b-accent': { type: 'color', value: '#B68A55' },
    '--b-olive': { type: 'color', value: '#5C6252' },
    '--b-border': { type: 'color', value: '#3D352B' },
    '--c-bg': { type: 'color', value: '#F4F3EE' },
    '--c-surface': { type: 'color', value: '#FAFAF6' },
    '--c-text': { type: 'color', value: '#16452F' },
    '--c-accent': { type: 'color', value: '#D96949' },
    '--c-celadon': { type: 'color', value: '#C6D3CB' },
    '--c-border': { type: 'color', value: '#CAD3CD' },
    '--theme-sanguo-accent': { type: 'color', value: '#A83C2D' },
    '--theme-greek-accent': { type: 'color', value: '#B68A55' },
    '--theme-rpg-accent': { type: 'color', value: '#245A45' },
    '--font-ui': { type: 'string', value: 'Noto Sans SC' },
    '--font-editorial': { type: 'string', value: 'Noto Serif SC' },
  },
  children: [
    directionA,
    directionB,
    directionC,
    logoBoard(),
    themeComparisonBoard(),
    tokenBoard(),
    motionBoard(),
    studioBoard(),
  ],
};

mkdirSync(dirname(outFile), { recursive: true });
writeFileSync(outFile, `${JSON.stringify(document, null, 2)}\n`, 'utf8');
