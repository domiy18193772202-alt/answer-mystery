/** Editorial source helpers only. Published runtime never imports these files. */
export const GLOBALS = [
  ['socialEnergy', '社交能量', '内敛', '外放'],
  ['exploration', '探索倾向', '守成', '探索'],
  ['decisionWarmth', '决策温度', '理性', '温情'],
  ['structure', '结构偏好', '灵活', '秩序'],
  ['risk', '风险偏好', '审慎', '冒险'],
  ['dominance', '主导倾向', '协同', '主导'],
  ['principle', '原则强度', '变通', '守则'],
  ['stress', '压力稳定', '易受扰动', '稳定'],
];
export const ALIASES = ['s', 'e', 'w', 'o', 'r', 'd', 'p', 't'];
export const o = (label, signals, image) => ({ label, signals, ...(image ? { image } : {}) });
export const q = (type, prompt, context, decisionStructure, options, extra = {}) => ({
  type,
  prompt,
  context,
  decisionStructure,
  options,
  ...extra,
});
export const event = (value) => {
  const [title, ...description] = value.split('~');
  return { title, description: description.join('~') };
};
/** Every paragraph, event, strength, blind spot and art composition below is individually authored. */
export function p(
  id,
  name,
  gender,
  title,
  identity,
  biography,
  events,
  traits,
  strengths,
  blindSpots,
  values,
  vector,
  art,
  source,
  extra = {},
) {
  return {
    id,
    name,
    gender,
    title,
    identity,
    biography,
    events: events.map(event),
    traits: traits.split('|'),
    strengths: strengths.split('|'),
    blindSpots: blindSpots.split('|'),
    values: values.split('|'),
    vector,
    art,
    source,
    ...extra,
  };
}
export const source = (
  reference,
  url,
  lens = 'historical',
  note = '事迹依照所列原典概述；人格向量、优势与盲点属于答案秘境的编辑解释，不是史实评定。',
) => ({ reference, url, lens, note });
export const ws = (book, chapter) =>
  `https://zh.wikisource.org/wiki/${encodeURIComponent(book)}/${encodeURIComponent(chapter)}`;
