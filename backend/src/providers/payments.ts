/**
 * Payment provider abstraction. Dev impl auto-confirms (no real charge);
 * Razorpay impl creates real orders + verifies webhook signatures.
 * Selected by env: PAYMENTS_ENABLED + RAZORPAY_* → Razorpay, else dev.
 */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { env } from '../env.js';

export interface ProviderOrder {
  providerOrderId: string;
  keyId: string | null; // public key id for the client Checkout (null in dev)
}

export interface PaymentProvider {
  readonly name: string;
  /** Whether real payment confirmation is required before fulfilling. */
  readonly requiresConfirmation: boolean;
  createOrder(amountInr: number, receipt: string, notes: Record<string, string>): Promise<ProviderOrder>;
  /** Verify a webhook payload's signature against the configured secret. */
  verifyWebhook(rawBody: string, signature: string | undefined): boolean;
}

class DevPaymentProvider implements PaymentProvider {
  readonly name = 'dev';
  readonly requiresConfirmation = false;
  async createOrder(_amountInr: number, receipt: string): Promise<ProviderOrder> {
    return { providerOrderId: `dev_${receipt}`, keyId: null };
  }
  verifyWebhook(): boolean {
    return true;
  }
}

class RazorpayPaymentProvider implements PaymentProvider {
  readonly name = 'razorpay';
  readonly requiresConfirmation = true;
  constructor(
    private readonly keyId: string,
    private readonly keySecret: string,
    private readonly webhookSecret: string,
  ) {}

  async createOrder(amountInr: number, receipt: string, notes: Record<string, string>): Promise<ProviderOrder> {
    const auth = Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64');
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        amount: amountInr * 100, // paise
        currency: 'INR',
        receipt,
        notes,
      }),
    });
    if (!res.ok) {
      const body = await res.text().catch(() => '');
      throw new Error(`Razorpay createOrder failed: ${res.status} ${body}`);
    }
    const data = (await res.json()) as { id: string };
    return { providerOrderId: data.id, keyId: this.keyId };
  }

  verifyWebhook(rawBody: string, signature: string | undefined): boolean {
    if (!signature) return false;
    const expected = createHmac('sha256', this.webhookSecret).update(rawBody).digest('hex');
    const a = Buffer.from(expected);
    const b = Buffer.from(signature);
    return a.length === b.length && timingSafeEqual(a, b);
  }
}

let _provider: PaymentProvider | null = null;
export function paymentProvider(): PaymentProvider {
  if (_provider) return _provider;
  if (env.PAYMENTS_ENABLED && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET) {
    _provider = new RazorpayPaymentProvider(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET, env.RAZORPAY_WEBHOOK_SECRET);
  } else {
    _provider = new DevPaymentProvider();
  }
  return _provider;
}
