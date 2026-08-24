import type {
  AuditLogRecord,
  PublicationValidationReport,
  StudioActor,
  StudioAuthoringSnapshot,
} from '@answer-mystery/domain/studio-authoring';

export interface StudioDashboardData {
  readonly worldCount: number;
  readonly testCount: number;
  readonly draftTests: number;
  readonly publishedTests: number;
  readonly characterCount: number;
  readonly questionCount: number;
  readonly latestPublication: StudioAuthoringSnapshot['publications'][number] | null;
  readonly validationWarnings: number;
}

export interface StudioLiveState {
  readonly ok: true;
  readonly actor: StudioActor;
  readonly snapshot: StudioAuthoringSnapshot;
  readonly validations: Readonly<Record<string, PublicationValidationReport>>;
  readonly audit: readonly AuditLogRecord[];
  readonly dashboard: StudioDashboardData;
}

export interface OperationStatus {
  readonly state: 'idle' | 'saving' | 'saved' | 'error' | 'conflict';
  readonly message: string;
}
