import { createHmac, timingSafeEqual } from 'node:crypto';
import {
  GrowthApplicationError,
  type PaymentProvider,
  type VerifiedPayment,
} from '@answer-mystery/domain/growth';

/** A local adapter, never a payment processor and never constructed in production. */
export class MockPaymentProvider implements PaymentProvider {
  readonly name = 'mock';
  constructor(
    private readonly secret: Uint8Array,
    environment: 'development' | 'test' | 'production',
  ) {
    if (environment === 'production' || secret.byteLength < 32)
      throw new GrowthApplicationError('PROVIDER_UNAVAILABLE');
  }
  createCallback(payment: VerifiedPayment) {
    const body = JSON.stringify(payment);
    return { body, signature: createHmac('sha256', this.secret).update(body).digest('hex') };
  }
  verifyCallback(body: string, signature: string): VerifiedPayment {
    const invalid = () => {
      throw new GrowthApplicationError('PAYMENT_INVALID');
    };
    if (Buffer.byteLength(body) > 4096 || !/^[a-f0-9]{64}$/.test(signature)) return invalid();
    const expected = createHmac('sha256', this.secret).update(body).digest();
    if (!timingSafeEqual(expected, Buffer.from(signature, 'hex'))) return invalid();
    let value: unknown;
    try {
      value = JSON.parse(body);
    } catch {
      return invalid();
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return invalid();
    const record = value as Record<string, unknown>;
    if (
      Object.keys(record).sort().join(',') !==
      'amountCents,buyerId,currency,orderId,provider,providerTransactionId'
    )
      return invalid();
    if (
      record.provider !== 'mock' ||
      !Number.isSafeInteger(record.amountCents) ||
      Number(record.amountCents) < 0
    )
      return invalid();
    for (const key of ['orderId', 'buyerId', 'providerTransactionId', 'currency']) {
      if (typeof record[key] !== 'string' || !/^[A-Za-z0-9._:-]{1,128}$/.test(record[key]))
        return invalid();
    }
    return record as unknown as VerifiedPayment;
  }
}
