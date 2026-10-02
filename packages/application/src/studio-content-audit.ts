import type { AuditLogRecord } from '@answer-mystery/domain/studio-authoring';

const contentActions = new Set([
  'CREATE_WORLD',
  'UPDATE_WORLD',
  'CREATE_TEST',
  'UPDATE_TEST',
  'DUPLICATE_TEST',
  'CREATE_QUESTION',
  'UPDATE_QUESTION',
  'DUPLICATE_QUESTION',
  'DELETE_QUESTION',
  'REORDER_QUESTIONS',
  'CREATE_OPTION',
  'UPDATE_OPTION',
  'DELETE_OPTION',
  'UPDATE_OPTION_WEIGHT',
  'CREATE_CHARACTER',
  'UPDATE_CHARACTER',
  'UPDATE_CHARACTER_VECTOR',
  'UPDATE_RESULT_TEMPLATE',
  'UPDATE_COMMERCIAL_CONFIG',
  'CREATE_ASSET',
  'IMPORT_CONTENT_PACK',
  'IMPORT_CANONICAL',
  'PUBLISH_TEST',
  'OFFLINE_TEST',
]);
export function isContentAudit(entry: AuditLogRecord): boolean {
  return (
    contentActions.has(entry.action) &&
    ['World', 'Test', 'Question', 'Option', 'Character', 'Asset'].includes(entry.entityType)
  );
}
