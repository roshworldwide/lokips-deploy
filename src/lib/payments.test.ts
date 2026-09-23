import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const apiPost = vi.fn();
const apiGet = vi.fn();
vi.mock('@/lib/apiClient', () => ({
  apiPost: (...a: unknown[]) => apiPost(...a),
  apiGet: (...a: unknown[]) => apiGet(...a),
}));

const {
  completePayment,
  paymentErrorMessage,
  PaymentCancelledError,
  PaymentFailedError,
} = await import('@/lib/payments');
type OrderResponse = Awaited<ReturnType<typeof import('@/lib/payments').purchase>> extends never
  ? never
  : Parameters<typeof completePayment>[0];

const order = (over: Record<string, unknown> = {}) => ({
  id: 'ord_1',
  kind: 'premium',
  amountInr: 499,
  currency: 'INR',
  status: 'created',
  provider: 'razorpay',
  providerOrderId: 'order_rzp1',
  providerPaymentId: null,
  failureReason: null,
  createdAt: 1,
  paidAt: null,
  refundedAt: null,
  ...over,
}) as OrderResponse['order'];

const handle = { keyId: 'rzp_test_x', orderId: 'order_rzp1', amount: 49900, currency: 'INR' };

/** Drives the fake Checkout modal the way Razorpay's script would. */
type Behaviour =
  | { type: 'success'; payload?: Record<string, string> }
  | { type: 'dismiss' }
  | { type: 'failed'; description?: string };

function installRazorpay(behaviour: Behaviour) {
  const opened = { count: 0, opts: null as Record<string, unknown> | null };
  class FakeRazorpay {
    private handlers: Record<string, (p: unknown) => void> = {};
    constructor(private opts: Record<string, unknown>) {
      opened.opts = opts;
    }
    on(event: string, cb: (p: unknown) => void) {
      this.handlers[event] = cb;
    }
    open() {
      opened.count += 1;
      // Razorpay invokes these asynchronously; matching that keeps the
      // promise wiring under test honest.
      setTimeout(() => {
        if (behaviour.type === 'success') {
          (this.opts.handler as (p: unknown) => void)({
            razorpay_order_id: 'order_rzp1',
            razorpay_payment_id: 'pay_1',
            razorpay_signature: 'sig_1',
            ...behaviour.payload,
          });
        } else if (behaviour.type === 'dismiss') {
          (this.opts.modal as { ondismiss: () => void }).ondismiss();
        } else {
          this.handlers['payment.failed']?.({ error: { description: behaviour.description ?? 'Card declined' } });
        }
      }, 0);
    }
  }
  (window as unknown as { Razorpay: unknown }).Razorpay = FakeRazorpay;
  return opened;
}

describe('razorpay checkout settlement', () => {
  beforeEach(() => {
    apiPost.mockReset();
    apiGet.mockReset();
    delete (window as unknown as { Razorpay?: unknown }).Razorpay;
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('an order the server already settled never opens Checkout', async () => {
    const opened = installRazorpay({ type: 'dismiss' });
    const r = await completePayment({ order: order({ status: 'paid' }), razorpay: null });
    expect(r).toEqual({ paid: true, orderId: 'ord_1' });
    expect(opened.count).toBe(0);
    expect(apiPost).not.toHaveBeenCalled();
  });

  /**
   * The behaviour this whole module was rewritten for: settle from the signed
   * Checkout callback instead of waiting on a webhook that may never arrive.
   */
  it('verifies the Checkout signature server-side and settles without polling', async () => {
    installRazorpay({ type: 'success' });
    apiPost.mockResolvedValueOnce({ ok: true, paid: true, order: order({ status: 'paid' }) });

    const r = await completePayment({ order: order(), razorpay: handle });

    expect(r.paid).toBe(true);
    expect(apiPost).toHaveBeenCalledWith('/payments/verify', {
      orderId: 'ord_1',
      razorpayOrderId: 'order_rzp1',
      razorpayPaymentId: 'pay_1',
      razorpaySignature: 'sig_1',
    });
    // Verification answered it — no need to fall back to polling.
    expect(apiGet).not.toHaveBeenCalled();
  });

  it('falls back to polling when verification cannot confirm it', async () => {
    installRazorpay({ type: 'success' });
    apiPost.mockRejectedValueOnce(new Error('verify unavailable'));
    apiGet.mockResolvedValueOnce({ order: order({ status: 'paid' }) });

    const r = await completePayment({ order: order(), razorpay: handle });

    expect(r.paid).toBe(true);
    expect(apiGet).toHaveBeenCalledWith('/payments/orders/ord_1');
  });

  it('reports a declined payment and tells the server so the order does not hang', async () => {
    installRazorpay({ type: 'failed', description: 'Card declined by issuer' });
    apiPost.mockResolvedValue({ ok: true });

    await expect(completePayment({ order: order(), razorpay: handle })).rejects.toBeInstanceOf(PaymentFailedError);
    expect(apiPost).toHaveBeenCalledWith('/payments/failed', {
      orderId: 'ord_1',
      reason: 'Card declined by issuer',
    });
  });

  it('a dismissed modal is a cancellation, not a failure — nothing is reported', async () => {
    installRazorpay({ type: 'dismiss' });
    await expect(completePayment({ order: order(), razorpay: handle })).rejects.toBeInstanceOf(PaymentCancelledError);
    // Nothing was charged, so the order must NOT be marked failed.
    expect(apiPost).not.toHaveBeenCalled();
  });

  it('never claims success when the payment could not be confirmed', async () => {
    vi.useFakeTimers();
    installRazorpay({ type: 'success' });
    apiPost.mockResolvedValueOnce({ ok: true, paid: false, order: order({ status: 'created' }) });
    apiGet.mockResolvedValue({ order: order({ status: 'created' }) });

    const p = completePayment({ order: order(), razorpay: handle });
    await vi.advanceTimersByTimeAsync(95_000);
    const r = await p;

    expect(r.paid).toBe(false);
    expect(r.reason).toMatch(/couldn't confirm/i);
  });

  it('surfaces the failure reason the server recorded', async () => {
    installRazorpay({ type: 'success' });
    apiPost.mockResolvedValueOnce({
      ok: true,
      paid: false,
      order: order({ status: 'failed', failureReason: 'Insufficient funds' }),
    });

    const r = await completePayment({ order: order(), razorpay: handle });
    expect(r).toMatchObject({ paid: false, reason: 'Insufficient funds' });
  });

  it('a refunded order is not re-chargeable', async () => {
    const opened = installRazorpay({ type: 'success' });
    const r = await completePayment({ order: order({ status: 'refunded' }), razorpay: handle });
    expect(r.paid).toBe(false);
    expect(opened.count).toBe(0);
  });

  it('passes the server-computed amount and order id straight to Checkout', async () => {
    const opened = installRazorpay({ type: 'success' });
    apiPost.mockResolvedValueOnce({ ok: true, paid: true, order: order({ status: 'paid' }) });
    await completePayment({ order: order(), razorpay: handle }, { name: 'A', email: 'a@b.c', contact: '999' });

    expect(opened.opts).toMatchObject({
      key: 'rzp_test_x',
      order_id: 'order_rzp1',
      amount: 49900,
      currency: 'INR',
      prefill: { name: 'A', email: 'a@b.c', contact: '999' },
    });
  });

  it('paymentErrorMessage stays quiet about cancellations', () => {
    expect(paymentErrorMessage(new PaymentCancelledError())).toBeNull();
    expect(paymentErrorMessage(new PaymentFailedError('Card declined. You were not charged.'))).toBe(
      'Card declined. You were not charged.',
    );
    expect(paymentErrorMessage(new Error('boom'))).toBe('boom');
    expect(paymentErrorMessage(null)).toBe('Something went wrong with the payment.');
  });
});
