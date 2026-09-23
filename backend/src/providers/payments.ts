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

/** What Razorpay tells us about a payment when we ask directly. */
export interface ProviderPayment {
  id: string;
  orderId: string | null;
  /** Paise. Compared against the order we created, never trusted from a client. */
  amount: number;
  currency: string;
  /** Razorpay's own lifecycle: created | authorized | captured | refunded | failed */
  status: string;
  errorDescription: string | null;
}

export interface PaymentProvider {
  readonly name: string;
  /** Whether real payment confirmation is required before fulfilling. */
  readonly requiresConfirmation: boolean;
  createOrder(amountInr: number, receipt: string, notes: Record<string, string>): Promise<ProviderOrder>;
  /** Verify a webhook payload's signature against the configured secret. */
  verifyWebhook(rawBody: string, signature: string | undefined): boolean;
  /**
   * Verify the handshake Checkout hands back to the BROWSER when a payment
   * succeeds: HMAC-SHA256("<order_id>|<payment_id>", key_secret). This is the
   * half of the integration that lets us settle an order the moment the payer
   * finishes, instead of waiting on a webhook that may be delayed, blocked by
   * a firewall, or simply not configured yet.
   */
  verifyPaymentSignature(providerOrderId: string, providerPaymentId: string, signature: string): boolean;
  /**
   * Read a payment back from the provider. Used as a second opinion before
   * fulfilling (status + amount), so a valid signature alone can never grant
   * an entitlement for a payment that did not actually capture.
   * `null` when the provider can't be reached — callers treat that as
   * "undetermined", not "invalid".
   */
  fetchPayment(providerPaymentId: string): Promise<ProviderPayment | null>;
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
  verifyPaymentSignature(): boolean {
    return true;
  }
  async fetchPayment(): Promise<ProviderPayment | null> {
    // Nothing to look up — dev orders never reach a real gateway. Returning
    // null means "undetermined", which is right: the dev provider settles at
    // creation time and never takes this path.
    return null;
  }
}

/** Constant-time compare of two hex digests of the same length. */
function safeEqualHex(expected: string, actual: string): boolean {
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(actual, 'utf8');
  return a.length === b.length && timingSafeEqual(a, b);
}

class RazorpayPaymentProvider implements PaymentProvider {
  readonly name = 'razorpay';
  readonly requiresConfirmation = true;
  constructor(
    private readonly keyId: string,
    private readonly keySecret: string,
    private readonly webhookSecret: string,
  ) {}

  private authHeader(): string {
    return `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString('base64')}`;
  }

  async createOrder(amountInr: number, receipt: string, notes: Record<string, string>): Promise<ProviderOrder> {
    const res = await fetch('https://api.razorpay.com/v1/orders', {
      method: 'POST',
      headers: { Authorization: this.authHeader(), 'Content-Type': 'application/json' },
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
    return safeEqualHex(expected, signature);
  }

  verifyPaymentSignature(providerOrderId: string, providerPaymentId: string, signature: string): boolean {
    if (!providerOrderId || !providerPaymentId || !signature) return false;
    // Note the SECRET here, not the webhook secret — Razorpay signs the
    // Checkout handshake with the API key secret. Mixing the two is the
    // classic way this check silently rejects every real payment.
    const expected = createHmac('sha256', this.keySecret)
      .update(`${providerOrderId}|${providerPaymentId}`)
      .digest('hex');
    return safeEqualHex(expected, signature);
  }

  async fetchPayment(providerPaymentId: string): Promise<ProviderPayment | null> {
    try {
      const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(providerPaymentId)}`, {
        headers: { Authorization: this.authHeader() },
      });
      if (!res.ok) return null;
      const p = (await res.json()) as {
        id: string;
        order_id?: string | null;
        amount?: number;
        currency?: string;
        status?: string;
        error_description?: string | null;
      };
      return {
        id: p.id,
        orderId: p.order_id ?? null,
        amount: Number(p.amount ?? 0),
        currency: p.currency ?? 'INR',
        status: String(p.status ?? ''),
        errorDescription: p.error_description ?? null,
      };
    } catch {
      return null;
    }
  }
}

let _provider: PaymentProvider | null = null;
export function paymentProvider(): PaymentProvider {
  if (_provider) return _provider;
  if (env.PAYMENTS_ENABLED && env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET && env.RAZORPAY_WEBHOOK_SECRET) {
    _provider = new RazorpayPaymentProvider(env.RAZORPAY_KEY_ID, env.RAZORPAY_KEY_SECRET, env.RAZORPAY_WEBHOOK_SECRET);
  } else {
    // The dev provider settles every order instantly and accepts any webhook.
    // That is exactly right locally and a hole in production: anyone hitting
    // POST /premium/subscribe would be granted the tier for free. Deploying
    // with PAYMENTS_ENABLED unset is easy to do by accident, so say so
    // loudly rather than let it pass as a working payment system.
    if (env.NODE_ENV === 'production') {
      console.error(
        '[payments] PRODUCTION IS RUNNING WITHOUT A PAYMENT GATEWAY. Orders auto-settle ' +
          'and entitlements (premium, job credits, ads, service bookings) are granted FREE. ' +
          'Set PAYMENTS_ENABLED=true plus RAZORPAY_KEY_ID / RAZORPAY_KEY_SECRET / ' +
          'RAZORPAY_WEBHOOK_SECRET to take real payments.',
      );
    }
    _provider = new DevPaymentProvider();
  }
  return _provider;
}

/** Test-only: drop the memoised provider so env changes take effect. */
export function resetPaymentProvider(): void {
  _provider = null;
}
