import type {
  PublicationValidationFinding,
  PublicationValidationReport,
  StudioAuthoringSnapshot,
  TestDraft,
} from '@answer-mystery/domain/studio-authoring';

export interface ContentFilters {
  readonly query: string;
  readonly worldId: string;
  readonly status: string;
  readonly problem: 'ALL' | 'BLOCKER' | 'PROBLEM';
}
export function filterStudioContent(
  tests: readonly TestDraft[],
  reports: Readonly<Record<string, PublicationValidationReport>>,
  filters: ContentFilters,
): readonly TestDraft[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return tests.filter((test) => {
    const report = reports[test.id];
    return (
      test.name.toLocaleLowerCase().includes(query) &&
      (!filters.worldId || test.worldId === filters.worldId) &&
      (!filters.status || test.status === filters.status) &&
      (filters.problem === 'ALL' ||
        (report?.blockers.length ?? 0) > 0 ||
        (filters.problem === 'PROBLEM' && (report?.warnings.length ?? 0) > 0))
    );
  });
}

/** Resolve persisted IDs, including dots, and reject references to a different test. */
export function findingDestination(
  snapshot: StudioAuthoringSnapshot,
  testId: string,
  finding: Pick<PublicationValidationFinding, 'path'>,
): string {
  const test = snapshot.tests.find((entry) => entry.id === testId);
  if (!test) return '/content';
  const workflow = `/content/${encodeURIComponent(test.slug)}`;
  const editor = `/tests/${encodeURIComponent(test.slug)}`;
  const path = finding.path;
  const match = <T extends { id: string }>(prefix: string, entries: readonly T[]) =>
    [...entries]
      .sort((a, b) => b.id.length - a.id.length)
      .find(
        (entry) => path === `${prefix}.${entry.id}` || path.startsWith(`${prefix}.${entry.id}.`),
      );
  const questions = snapshot.questions.filter((entry) => entry.testId === testId);
  const question = match('questions', questions);
  const option = match(
    'options',
    snapshot.options.filter((entry) => questions.some((q) => q.id === entry.questionId)),
  );
  if (question || option)
    return `${editor}?question=${encodeURIComponent(question?.id ?? option!.questionId)}`;
  const linkedIds = new Set(
    snapshot.testCharacters
      .filter((entry) => entry.testId === testId)
      .map((entry) => entry.characterId),
  );
  const characters = snapshot.characters.filter((entry) => linkedIds.has(entry.id));
  const character =
    match('characters', characters) ??
    match('testCharacters', characters) ??
    match('localCharacterVectors', characters);
  if (character) {
    const tab = path.includes('.resultTemplate')
      ? 'result'
      : /[Vv]ector/.test(path)
        ? 'vector'
        : 'identity';
    return `/characters/${encodeURIComponent(character.id)}?test=${encodeURIComponent(testId)}&tab=${tab}`;
  }
  const asset = match('assets', snapshot.assets);
  if (asset)
    return `/assets?asset=${encodeURIComponent(asset.id)}#asset-${encodeURIComponent(asset.id)}`;
  if (path === 'commercial' || path.startsWith('commercial.'))
    return `${editor}?section=commercial`;
  if (path === 'world' || path.startsWith('world.'))
    return `/worlds?world=${encodeURIComponent(test.worldId)}`;
  if (path === 'test' || path.startsWith('test.')) return `${editor}?section=test`;
  if (path === 'questions') return `${workflow}/questions`;
  if (path === 'characters') return `${workflow}/characters`;
  if (path === 'dimensions' || path.startsWith('dimensions.')) return `${workflow}/mapping`;
  return `${workflow}/basics`;
}
