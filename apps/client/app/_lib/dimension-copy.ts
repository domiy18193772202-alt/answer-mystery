interface DimensionCopy {
  readonly endpoints: readonly [string, string];
  readonly context?: string;
  readonly titles?: readonly [string, string];
}

const dimensionCopy: Readonly<Record<string, DimensionCopy>> = {
  socialEnergy: {
    endpoints: ['独立蓄能', '在协作中获得动能'],
    context: '需要自己消化，还是和别人一起获得状态时',
    titles: ['你更习惯先自己把状态攒起来', '并肩行动时，你更容易找到状态'],
  },
  exploration: {
    endpoints: ['信任已经验证的办法', '走向还不熟悉的方向'],
    context: '熟悉的办法和未知的方向同时出现时',
    titles: ['熟悉而可靠的办法，会先得到你的信任', '未知没有让你退后，反而会勾起好奇'],
  },
  decisionWarmth: {
    endpoints: ['先做理性权衡', '优先照顾他人的处境'],
    context: '利弊判断和他人的处境需要同时照顾时',
    titles: ['做决定时，你会先把利弊想清楚', '他人的处境，会先进入你的判断'],
  },
  structure: {
    endpoints: ['保留临场调整的空间', '事先建立清楚的秩序'],
    context: '当计划和临场变化撞在一起时',
    titles: ['计划可以有，但你会给临场变化留位置', '开始行动前，你喜欢先把顺序理清楚'],
  },
  risk: {
    endpoints: ['保留安全余量', '承担更多不确定性'],
    context: '安全余量和一次值得冒险的机会摆在一起时',
    titles: ['行动之前，你会先给自己留出安全余量', '机会值得时，你愿意承担一些不确定性'],
  },
  dominance: {
    endpoints: ['配合并支持他人', '主动组织局面'],
    context: '需要跟随配合，还是主动带动局面时',
    titles: ['你更愿意补好位置，而不是每次都接过指挥', '局面需要有人推动时，你会主动站出来'],
  },
  principle: {
    endpoints: ['根据情境灵活权衡', '守住已经确认的原则'],
    context: '当原则和现实情况不能两全时',
    titles: ['规则重要，但你不会不看情况地死守', '有些原则一旦确认，你就不愿轻易放下'],
  },
  stress: {
    endpoints: ['敏锐感受局势压力', '稳定恢复行动节奏'],
    context: '压力涌上来，需要先感受变化还是尽快恢复行动时',
    titles: ['压力一来，你会先敏锐地感受到变化', '压力之下，你更快把自己带回行动'],
  },
  'dimension.gate7.afterlight.controlVsTrust': {
    endpoints: ['掌握关键决定', '把一部分决定交给同伴'],
  },
  'dimension.gate7.afterlight.flexibilityVsOrder': {
    endpoints: ['保留行动弹性', '先建立共同秩序'],
  },
  'dimension.gate7.afterlight.escapeVsRebuild': {
    endpoints: ['向外寻找新的可能', '留在原地重新建立生活'],
  },
  'dimension.gate7.greek-myth.fateVsRebellion': {
    endpoints: ['接受暂时无法改变的处境', '主动反抗既定安排'],
    context: '面对暂时无法改变的处境时',
    titles: ['有些暂时改变不了的事，你愿意先接受', '面对既定安排，你更想亲手改写它'],
  },
  'dimension.gate7.greek-myth.homeVsGlory': {
    endpoints: ['守住身边的人与家园', '追求更远处的荣耀'],
    context: '当守住身边的人与追求更远处的荣耀不能两全时',
    titles: ['眼前的人和家园，会先被你护住', '你很难对荣誉和输赢完全无所谓'],
  },
  'dimension.gate7.greek-myth.desireVsResponsibility': {
    endpoints: ['承认自己的欲望', '优先承担责任'],
    context: '当自己的欲望和需要承担的责任撞在一起时',
    titles: ['你愿意先承认自己真正想要什么', '责任出现时，你会先把它接住'],
  },
  'dimension.gate7.honor-of-kings.engageVsCounterEngage': {
    endpoints: ['主动打开局面', '等待更合适的反击时机'],
  },
  'dimension.gate7.honor-of-kings.roamVsFarm': {
    endpoints: ['尽早游走支援', '先稳住自己的发育节奏'],
  },
  'dimension.gate7.honor-of-kings.burstVsSustain': {
    endpoints: ['抓住短暂窗口集中行动', '保持持续而稳定的影响'],
  },
  'dimension.gate7.honor-of-kings.protectVsExecute': {
    endpoints: ['优先保护队友', '把握机会完成收尾'],
  },
  'dimension.gate7.honor-of-kings.controlVsSingleTarget': {
    endpoints: ['先控制更大的局面', '集中处理最关键的目标'],
  },
  'dimension.gate7.honor-of-kings.riskDiveVsStableMacro': {
    endpoints: ['承担风险主动切入', '先把整体局势经营稳妥'],
  },
  'dimension.gate7.journey-west.soloVsTeam': {
    endpoints: ['独自承担这段路', '与同伴一起前进'],
  },
  'dimension.gate7.journey-west.desireVsDiscipline': {
    endpoints: ['承认当下的欲望', '用自律约束行动'],
  },
  'dimension.gate7.journey-west.certaintyVsReflection': {
    endpoints: ['相信已经形成的判断', '继续反省自己的判断'],
  },
  'dimension.gate7.shanhai.reverenceVsTransgression': {
    endpoints: ['对未知保持敬畏', '主动越过已有边界'],
  },
  'dimension.gate7.shanhai.guardianVsWanderer': {
    endpoints: ['守护眼前重要的事物', '走向更远的地方游历'],
  },
  'dimension.gate7.shanhai.selfVsSacrifice': {
    endpoints: ['先保全自己', '为更重要的事作出奉献'],
  },
  'dimension.gate7.shanhai.orderVsMetamorphosis': {
    endpoints: ['维持清楚稳定的形态', '接受持续发生的变化'],
  },
  'dimension.gate7.three-kingdoms.strategyVsForce': {
    endpoints: ['先用谋略改变局势', '用直接行动打开局面'],
  },
  'dimension.gate7.three-kingdoms.benevolenceVsUtility': {
    endpoints: ['优先顾及情义', '优先判断实际得失'],
  },
  'dimension.gate7.three-kingdoms.stabilityVsExpansion': {
    endpoints: ['守住已经建立的局面', '继续向外拓展'],
  },
  'dimension.gate7.three-kingdoms.patienceVsDirectness': {
    endpoints: ['等待更合适的时机', '直接推动事情发生'],
  },
  'dimension.gate7.three-kingdoms.allianceVsAutocracy': {
    endpoints: ['通过结盟形成力量', '独自掌握关键决定'],
  },
};

function copyFor(dimensionId: string): DimensionCopy | undefined {
  return (
    dimensionCopy[dimensionId] ??
    Object.entries(dimensionCopy).find(([key]) => key.endsWith(`.${dimensionId}`))?.[1]
  );
}

export function dimensionTendencyFor(dimensionId: string, value: number): string {
  const copy = copyFor(dimensionId);
  if (!copy) return value >= 50 ? '更主动地推进眼前的选择' : '先为眼前的选择保留余地';
  return copy.endpoints[value >= 50 ? 1 : 0];
}

export function dimensionChoiceContextFor(dimensionId: string): string {
  const copy = copyFor(dimensionId);
  if (!copy) return '面对这类具体选择时';
  return copy.context ?? `当「${copy.endpoints[0]}」和「${copy.endpoints[1]}」需要取舍时`;
}

export function dimensionBehaviorTitleFor(dimensionId: string, value: number): string {
  const copy = copyFor(dimensionId);
  const side = value >= 50 ? 1 : 0;
  return copy?.titles?.[side] ?? `你更愿意${dimensionTendencyFor(dimensionId, value)}`;
}

export function dimensionChangeDirectionFor(dimensionId: string, delta: number): string {
  const copy = copyFor(dimensionId);
  if (!copy) return '这次呈现的方向有所变化';
  return `这次更靠近「${copy.endpoints[delta >= 0 ? 1 : 0]}」`;
}
