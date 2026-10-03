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
  readonly validationBlockers: number;
  readonly registeredUsers: number | null;
  readonly guestUsers: number | null;
  readonly todayStarted: number | null;
  readonly todayCompleted: number | null;
  readonly todaySaved: number | null;
  readonly returningUsers: number | null;
  readonly orderCount: number | null;
}

export interface StudioLiveState {
  readonly operationsV2Enabled?: boolean;
  readonly localReviewLoginEnabled?: boolean;
  readonly environment?: 'development' | 'test' | 'production';
  readonly clientOrigin: string;
  readonly templateFindings: readonly {
    code: string;
    path: string;
    message: string;
    severity: string;
  }[];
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
  readonly diagnostic?: {
    readonly action: string;
    readonly status: number;
    readonly code: string;
  };
}
