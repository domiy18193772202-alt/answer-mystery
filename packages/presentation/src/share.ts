export interface MiniappShareInput {
  readonly worldSlug: string;
  readonly worldName: string;
  readonly identityName?: string | null;
  readonly oneLineResult?: string | null;
}

export interface MiniappSharePayload {
  readonly title: string;
  readonly path: string;
}

function cleanShareText(value: string, maximum: number): string {
  return value
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    .slice(0, maximum);
}

export function buildMiniappSharePayload(input: MiniappShareInput): MiniappSharePayload {
  const worldName = cleanShareText(input.worldName, 24) || '这个秘境';
  const identityName = cleanShareText(input.identityName ?? '', 24);
  const resultLine = cleanShareText(input.oneLineResult ?? '', 46);
  const title = identityName
    ? `我在${worldName}遇见了${identityName}${resultLine ? `：${resultLine}` : ''}`
    : `${worldName}已开启，看看你在这个世界是谁`;
  const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(input.worldSlug)
    ? input.worldSlug
    : 'three-kingdoms';
  return {
    title: cleanShareText(`${title}｜答案秘境`, 96),
    path: `/pages/world/index?slug=${encodeURIComponent(slug)}`,
  };
}
