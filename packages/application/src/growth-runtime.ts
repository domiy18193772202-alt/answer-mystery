import type { GrowthUnitOfWork } from '@answer-mystery/domain/growth';
import { MockPaymentProvider } from '@answer-mystery/payments';
import { AccessResolver } from './access-resolver';
import { CommerceService } from './commerce-service';
import { GrowthLifecycleService } from './growth-lifecycle-service';
import { GrowthOperationsService } from './growth-operations-service';
import type { PublishedContentService } from './published-content-service';
import { RewardLedgerService } from './reward-ledger-service';
import { SharingService } from './sharing-service';
import { StageProfileService } from './stage-profile-service';
import { ProfileCheckpointService } from './profile-checkpoint-service';

export function createGrowthServices(options: {
  unitOfWork: GrowthUnitOfWork;
  published: PublishedContentService;
  environment: 'development' | 'test' | 'production';
  paymentSecret: Uint8Array | null;
  now?: () => string;
}) {
  const { unitOfWork, published, environment, paymentSecret } = options;
  const now = options.now ?? (() => new Date().toISOString());
  const provider =
    environment !== 'production' && paymentSecret
      ? new MockPaymentProvider(paymentSecret, environment)
      : null;
  const checkpoints = new ProfileCheckpointService(unitOfWork, published, now);
  return {
    profiles: new StageProfileService(unitOfWork, checkpoints, now),
    checkpoints,
    sharing: new SharingService(unitOfWork, published, checkpoints, now),
    rewards: new RewardLedgerService(unitOfWork, now),
    lifecycle: new GrowthLifecycleService(unitOfWork, published, checkpoints, now),
    commerce: new CommerceService(unitOfWork, provider, environment, now),
    access: new AccessResolver(unitOfWork, environment, now),
    operations: new GrowthOperationsService(unitOfWork, now),
  };
}
