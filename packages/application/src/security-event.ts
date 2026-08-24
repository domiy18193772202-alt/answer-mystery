export type SecurityEvent =
  | {
      readonly type: 'invalid_credential';
      readonly credentialKind: 'guest' | 'mock_auth';
      readonly reason: string;
    }
  | {
      readonly type: 'cross_user_claim';
      readonly operation: 'claim_guest_history';
    }
  | {
      readonly type: 'rate_limit';
      readonly operation: string;
    };

export interface SecurityEventSink {
  record(event: SecurityEvent): void;
}

export const NO_OP_SECURITY_EVENT_SINK: SecurityEventSink = {
  record() {},
};

export function createCollectingSecurityEventSink(): SecurityEventSink & {
  readonly events: readonly SecurityEvent[];
} {
  const events: SecurityEvent[] = [];
  return {
    events,
    record(event) {
      events.push(structuredClone(event));
    },
  };
}
