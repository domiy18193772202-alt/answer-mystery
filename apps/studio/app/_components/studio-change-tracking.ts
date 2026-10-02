import type {
  AuditLogRecord,
  PublicationRecord,
  StudioAuthoringSnapshot,
} from '@answer-mystery/domain/studio-authoring';
import { isContentAudit } from '../../../../packages/application/src/studio-content-audit';

export function filterPublications(
  snapshot: StudioAuthoringSnapshot,
  filters: { testId: string; query: string; position: string; status: string },
) {
  return [...snapshot.publications]
    .filter((p) => {
      const version = snapshot.testVersions.find((v) => v.id === p.testVersionId);
      const test = snapshot.tests.find((t) => t.id === p.testId) ?? version?.snapshot.test;
      return (
        (filters.testId === 'ALL' || p.testId === filters.testId) &&
        (filters.status === 'ALL' || p.status === filters.status) &&
        (filters.position === 'ALL' || publicationPosition(snapshot, p) === filters.position) &&
        `${test?.name ?? ''} ${p.testId} ${p.notes}`
          .toLowerCase()
          .includes(filters.query.trim().toLowerCase())
      );
    })
    .sort((a, b) => b.publishedAt.localeCompare(a.publishedAt));
}

export function publicationPosition(snapshot: StudioAuthoringSnapshot, record: PublicationRecord) {
  const current = snapshot.currentPublications.some(
    (p) => p.testId === record.testId && p.publicationId === record.id,
  );
  return current
    ? record.status === 'published'
      ? '当前线上版本'
      : '当前内部版本'
    : '历史发布版本';
}

export function auditObjectLink(
  snapshot: StudioAuthoringSnapshot,
  entry: AuditLogRecord,
): string | undefined {
  if (entry.entityType === 'World') return `/worlds?world=${encodeURIComponent(entry.entityId)}`;
  if (entry.entityType === 'Character') return `/characters/${encodeURIComponent(entry.entityId)}`;
  if (entry.entityType === 'Asset') return `/assets?asset=${encodeURIComponent(entry.entityId)}`;
  const question =
    entry.entityType === 'Question'
      ? snapshot.questions.find((q) => q.id === entry.entityId)
      : entry.entityType === 'Option'
        ? snapshot.questions.find(
            (q) => q.id === snapshot.options.find((o) => o.id === entry.entityId)?.questionId,
          )
        : undefined;
  const testId = entry.entityType === 'Test' ? entry.entityId : question?.testId;
  const test = snapshot.tests.find((t) => t.id === testId);
  return test
    ? `/tests/${encodeURIComponent(test.slug)}${question ? `?question=${encodeURIComponent(question.id)}` : ''}`
    : undefined;
}

export function auditStage(entry: AuditLogRecord) {
  return entry.action === 'PUBLISH_TEST'
    ? '发布版本'
    : entry.action === 'OFFLINE_TEST'
      ? '下线操作'
      : isContentAudit(entry)
        ? '草稿修改'
        : '其他操作';
}
