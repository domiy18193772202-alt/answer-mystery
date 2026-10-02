export const ANALYTICS_EVENTS = [
  'landing_view',
  'world_list_view',
  'world_view',
  'test_started',
  'question_progressed',
  'test_completed',
  'result_viewed',
  'result_evidence_viewed',
  'save_archive_cta_viewed',
  'account_prompt_viewed',
  'registration_succeeded',
  'registration_failed',
  'login_succeeded',
  'login_failed',
  'guest_claim_succeeded',
  'guest_claim_failed',
  'logout_completed',
  'return_visit',
  'history_opened',
  'historical_result_opened',
  'recovery_started',
  'recovery_succeeded',
  'recovery_failed',
  'account_export_started',
  'account_export_succeeded',
  'account_export_failed',
  'account_delete_started',
  'account_delete_succeeded',
  'account_delete_failed',
  'identity_claimed',
  'profile_viewed',
  'profile_checkpoint_created',
  'profile_timeline_viewed',
  'retake_completed',
  'profile_share_created',
  'next_mystery_selected',
  'collection_viewed',
  'share_created',
  'share_opened',
  'share_landing_viewed',
  'share_test_started',
  'share_test_completed',
  'share_claimed',
  'referral_qualified',
  'reward_earned',
  'reward_spent',
  'offer_viewed',
  'checkout_started',
  'order_created',
  'mock_payment_completed',
  'entitlement_granted',
] as const;
export type AnalyticsEventName = (typeof ANALYTICS_EVENTS)[number];
export const CLIENT_ANALYTICS_EVENTS = [
  'landing_view',
  'world_list_view',
  'world_view',
  'question_progressed',
  'result_viewed',
  'result_evidence_viewed',
  'save_archive_cta_viewed',
  'account_prompt_viewed',
  'registration_succeeded',
  'registration_failed',
  'login_succeeded',
  'login_failed',
  'guest_claim_succeeded',
  'guest_claim_failed',
  'return_visit',
  'history_opened',
  'historical_result_opened',
  'recovery_started',
  'recovery_succeeded',
  'recovery_failed',
  'account_export_started',
  'account_export_succeeded',
  'account_export_failed',
  'account_delete_started',
  'account_delete_failed',
  'profile_viewed',
  'profile_timeline_viewed',
  'next_mystery_selected',
  'collection_viewed',
  'offer_viewed',
] as const;
export type ClientAnalyticsEventName = (typeof CLIENT_ANALYTICS_EVENTS)[number];
export interface AnalyticsEvent {
  readonly id: string;
  readonly name: AnalyticsEventName;
  readonly userId: string | null;
  readonly anonymousId: string | null;
  readonly worldId: string | null;
  readonly testId: string | null;
  readonly version: string | null;
  readonly shareId: string | null;
  readonly dedupeKey: string;
  readonly occurredAt: string;
}
export interface FunnelStep {
  readonly name: string;
  readonly count: number;
}
export interface AnalyticsSummary {
  readonly eventCounts: Readonly<Record<string, number>>;
  readonly todayEventCounts: Readonly<Record<string, number>>;
  readonly funnel: readonly FunnelStep[];
  readonly shareFunnel: readonly FunnelStep[];
  readonly newUsers: number;
  readonly returningUsers: number;
  readonly completedTestsPerUser: number;
  readonly exploredWorldsPerUser: number;
  readonly claimConversion: number | null;
  readonly shareConversion: number | null;
  readonly worldPopularity: readonly { worldId: string; count: number }[];
  readonly retentionDefinition: string;
}
