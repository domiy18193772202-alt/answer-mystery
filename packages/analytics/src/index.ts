import type { AnalyticsEvent, AnalyticsSummary, FunnelStep } from '@answer-mystery/domain/growth';

const JOURNEY = [
  'landing_view',
  'world_view',
  'test_started',
  'test_completed',
  'result_viewed',
  'save_archive_cta_viewed',
  'identity_claimed',
] as const;
const SHARE_JOURNEY = [
  'share_opened',
  'share_test_started',
  'share_test_completed',
  'referral_qualified',
] as const;
function orderedFunnel(
  subjects: ReadonlyMap<string, readonly AnalyticsEvent[]>,
  steps: readonly string[],
): readonly FunnelStep[] {
  const counts = steps.map(() => 0);
  for (const events of subjects.values()) {
    let cursor = 0;
    for (const event of events)
      if (event.name === steps[cursor]) {
        counts[cursor] += 1;
        cursor += 1;
      }
  }
  return steps.map((name, index) => ({ name, count: counts[index]! }));
}
export function summarizeAnalytics(
  events: readonly AnalyticsEvent[],
  aliases: readonly { anonymousId: string; userId: string }[],
  now: string,
): AnalyticsSummary {
  const aliasMap = new Map(aliases.map((entry) => [entry.anonymousId, entry.userId]));
  const subjects = new Map<string, AnalyticsEvent[]>();
  const counts: Record<string, number> = {};
  const todayCounts: Record<string, number> = {};
  const worlds = new Map<string, number>();
  const shareSubjects = new Map<string, AnalyticsEvent[]>();
  const today = now.slice(0, 10);
  for (const event of [...events].sort((a, b) => a.occurredAt.localeCompare(b.occurredAt))) {
    counts[event.name] = (counts[event.name] ?? 0) + 1;
    if (event.occurredAt.slice(0, 10) === today) {
      todayCounts[event.name] = (todayCounts[event.name] ?? 0) + 1;
    }
    const user = event.userId ?? (event.anonymousId ? aliasMap.get(event.anonymousId) : null);
    const subject = user ? `user:${user}` : event.anonymousId ? `guest:${event.anonymousId}` : null;
    if (subject) {
      subjects.set(subject, [...(subjects.get(subject) ?? []), event]);
      if (event.shareId) {
        const key = `${event.shareId}:${subject}`;
        shareSubjects.set(key, [...(shareSubjects.get(key) ?? []), event]);
      }
    }
    if (event.name === 'test_completed' && event.worldId)
      worlds.set(event.worldId, (worlds.get(event.worldId) ?? 0) + 1);
  }
  let newUsers = 0,
    returningUsers = 0,
    tests = 0,
    worldCount = 0,
    registered = 0,
    returnedAfterJourney = 0;
  for (const [subject, history] of subjects) {
    if (!subject.startsWith('user:')) continue;
    registered += 1;
    const days = new Set(history.map((entry) => entry.occurredAt.slice(0, 10)));
    if (history[0]?.occurredAt.slice(0, 10) === today) newUsers += 1;
    if (days.has(today) && [...days].some((day) => day < today)) returningUsers += 1;
    let cursor = 0;
    let savedDay: string | null = null;
    for (const event of history) {
      if (event.name === JOURNEY[cursor]) {
        cursor += 1;
        if (cursor === JOURNEY.length) savedDay = event.occurredAt.slice(0, 10);
      }
      if (savedDay && today > savedDay && event.occurredAt.slice(0, 10) === today) {
        returnedAfterJourney += 1;
        break;
      }
    }
    const completed = history.filter((entry) => entry.name === 'test_completed');
    tests += completed.length;
    worldCount += new Set(completed.map((entry) => entry.worldId).filter(Boolean)).size;
  }
  const funnel = orderedFunnel(subjects, JOURNEY);
  const shareFunnel = orderedFunnel(shareSubjects, SHARE_JOURNEY);
  const saveCount = funnel.find((entry) => entry.name === 'save_archive_cta_viewed')!.count;
  const claimed = funnel.find((entry) => entry.name === 'identity_claimed')!.count;
  return {
    eventCounts: counts,
    todayEventCounts: todayCounts,
    funnel: [...funnel, { name: 'return', count: returnedAfterJourney }],
    shareFunnel: [{ name: 'share_created', count: counts.share_created ?? 0 }, ...shareFunnel],
    newUsers,
    returningUsers,
    completedTestsPerUser: registered ? tests / registered : 0,
    exploredWorldsPerUser: registered ? worldCount / registered : 0,
    claimConversion: saveCount ? claimed / saveCount : null,
    shareConversion: shareFunnel[0]!.count ? shareFunnel[3]!.count / shareFunnel[0]!.count : null,
    worldPopularity: [...worlds]
      .map(([worldId, count]) => ({ worldId, count }))
      .sort((a, b) => b.count - a.count || a.worldId.localeCompare(b.worldId)),
    retentionDefinition:
      'Registered subjects, merged with claimed guest history; new = first observed UTC day today; returning = activity today and on an earlier UTC day. Funnels require ordered events for the same canonical subject; share funnel also requires the same share.',
  };
}
