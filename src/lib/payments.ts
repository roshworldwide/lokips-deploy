import { apiGet, apiPost } from '@/lib/apiClient';

/**
 * Razorpay Checkout wrapper.
 *
 * Amounts are computed SERVER-SIDE from a fixed price table — nothing here
 * sends a price, and the backend ignores one if it arrives. Entitlements are
 * granted only once the backend is satisfied the money moved.
 *
 * Settlement has two independent paths, and this module uses both:
 *
 *   1. Checkout hands the browser `{ razorpay_payment_id, razorpay_order_id,
 *      razorpay_signature }` the moment a payment succeeds. We POST those to
 *      `/payments/verify`, which checks the HMAC under the API key secret and
 *      fulfils immediately. This is the fast path, and the one that works when
 *      the webhook is slow, blocked, or not yet configured.
 *   2. The provider's webhook, which settles the order server-side even if the
 *      payer closes the tab mid-redirect. If (1) hasn't already resolved the
 *      order we fall back to polling for it.
 *
 * Before verify existed, (2) was the ONLY path — so a payer whose webhook
 * never landed was charged and then watched a 90-second poll time out.
 *
 * In dev (PAYMENTS_ENABLED=false server-side) the order comes back already
 * `paid`, so the whole flow resolves without opening Checkout at all.
 */

export type OrderKind = 'premium' | 'ads';

export type OrderStatus = 'created' | 'paid' | 'failed' | 'refunded';

export interface ApiOrder {
  id: string;
  kind: string;
  amountInr: number;
  currency: string;
  status: OrderStatus;
  provider: string;
  providerOrderId: string | null;
  providerPaymentId: string | null;
  /** Set on a failed order — safe to show the payer. */
  failureReason: string | null;
  createdAt: number;
  paidAt: number | null;
  refundedAt: number | null;
}

export interface RazorpayHandle {
  keyId: string | null;
  orderId: string | null;
  amount: number;
  currency: string;
}

export interface OrderResponse {
  order: ApiOrder;
  razorpay: RazorpayHandle | null;
}

export interface PurchaseResult {
  paid: boolean;
  orderId: string;
  /** Populated when the payment did not go through, for the UI to explain. */
  reason?: string;
}

/** Raised when the payer closes Checkout without paying. Not an error state. */
export class PaymentCancelledError extends Error {
  constructor() {
    super('Payment was cancelled.');
    this.name = 'PaymentCancelledError';
  }
}

export class PaymentFailedError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PaymentFailedError';
  }
}

interface CheckoutSuccess {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayInstance {
  open: () => void;
  close?: () => void;
  on: (event: string, cb: (payload: unknown) => void) => void;
}
interface RazorpayCtor {
  new (opts: Record<string, unknown>): RazorpayInstance;
}
declare global {
  interface Window {
    Razorpay?: RazorpayCtor;
  }
}

const CHECKOUT_SRC = 'https://checkout.razorpay.com/v1/checkout.js';

function loadRazorpay(): Promise<boolean> {
  return new Promise((resolve) => {
    if (window.Razorpay) return resolve(true);
    const existing = document.getElementById('razorpay-checkout-js') as HTMLScriptElement | null;
    if (existing) {
      existing.addEventListener('load', () => resolve(true));
      existing.addEventListener('error', () => resolve(false));
      return;
    }
    const s = document.createElement('script');
    s.id = 'razorpay-checkout-js';
    s.src = CHECKOUT_SRC;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

/** Warm the Checkout script so the modal opens instantly when it's needed. */
export function preloadCheckout(): void {
  void loadRazorpay();
}

export interface PaymentsConfig {
  provider: string;
  /** false = dev provider; orders settle instantly and Checkout never opens. */
  live: boolean;
  currency: string;
}

let configCache: Promise<PaymentsConfig> | null = null;
export function getPaymentsConfig(): Promise<PaymentsConfig> {
  configCache ??= apiGet<PaymentsConfig>('/payments/config').catch(() => ({
    provider: 'unknown',
    live: true,
    currency: 'INR',
  }));
  return configCache;
}

/**
 * Hand the signed Checkout result to the server. Resolves to the settled
 * order, or null when the server couldn't confirm it (in which case the
 * caller falls back to polling and lets the webhook decide).
 */
async function verifyPayment(orderId: string, r: CheckoutSuccess): Promise<ApiOrder | null> {
  try {
    const res = await apiPost<{ ok: boolean; paid: boolean; order: ApiOrder }>('/payments/verify', {
      orderId,
      razorpayOrderId: r.razorpay_order_id,
      razorpayPaymentId: r.razorpay_payment_id,
      razorpaySignature: r.razorpay_signature,
    });
    return res.order;
  } catch {
    // Verification is an optimisation, never the last word: the payer may well
    // have paid, and the webhook is still coming. Fall through to polling.
    return null;
  }
}

/** Best-effort: tell the server a Checkout attempt failed, so the order doesn't hang. */
async function reportFailure(orderId: string, reason: string): Promise<void> {
  try {
    await apiPost('/payments/failed', { orderId, reason });
  } catch {
    /* the webhook will settle it either way */
  }
}

async function pollOrder(orderId: string, timeoutMs = 90_000): Promise<ApiOrder | null> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await apiGet<{ order: ApiOrder }>(`/payments/orders/${encodeURIComponent(orderId)}`);
      if (r.order.status !== 'created') return r.order;
    } catch {
      /* transient — keep polling until the deadline */
    }
    await new Promise((res) => setTimeout(res, 2000));
  }
  return null;
}

export interface PurchaseOpts {
  name?: string;
  email?: string;
  contact?: string;
  description?: string;
  /** Overrides the "Lokips" title in the Checkout modal. */
  title?: string;
}

/** Complete an already-created order (e.g. returned by /premium/subscribe). */
export async function completePayment(res: OrderResponse, opts: PurchaseOpts = {}): Promise<PurchaseResult> {
  const { order, razorpay } = res;

  if (order.status === 'paid') return { paid: true, orderId: order.id };
  if (order.status === 'refunded') return { paid: false, orderId: order.id, reason: 'This order was refunded.' };
  if (order.status === 'failed') {
    return { paid: false, orderId: order.id, reason: order.failureReason ?? 'Payment failed.' };
  }
  // No Checkout handle means the server isn't running a live gateway; there is
  // nothing to open and nothing was charged.
  if (!razorpay || !razorpay.orderId || !razorpay.keyId) {
    return { paid: false, orderId: order.id, reason: 'Payments are not available right now.' };
  }

  if (!(await loadRazorpay()) || !window.Razorpay) {
    throw new Error('Could not load the payment gateway. Please check your connection and try again.');
  }

  const settled = await new Promise<ApiOrder | null>((resolve, reject) => {
    let done = false;
    const finish = (v: ApiOrder | null) => {
      if (done) return;
      done = true;
      resolve(v);
    };
    const fail = (e: Error) => {
      if (done) return;
      done = true;
      reject(e);
    };

    const rzp = new window.Razorpay!({
      key: razorpay.keyId,
      order_id: razorpay.orderId,
      amount: razorpay.amount,
      currency: razorpay.currency,
      name: opts.title ?? 'Lokips',
      description: opts.description ?? order.kind,
      prefill: { name: opts.name, email: opts.email, contact: opts.contact },
      notes: { lokipsOrderId: order.id },
      theme: { color: '#1D9BF0' },
      retry: { enabled: false },
      handler: (payload: CheckoutSuccess) => {
        // Fast path: the server-verified signature settles it right now. Only
        // if that doesn't confirm do we wait on the webhook.
        verifyPayment(order.id, payload)
          .then((o) => (o && o.status !== 'created' ? o : pollOrder(order.id)))
          .then(finish)
          .catch(() => pollOrder(order.id).then(finish).catch(() => finish(null)));
      },
      modal: {
        // Dismissing the modal is a cancellation, not a failure — the payer
        // was not charged, so don't mark the order failed on the server.
        ondismiss: () => fail(new PaymentCancelledError()),
      },
    });

    rzp.on('payment.failed', (payload: unknown) => {
      const description =
        (payload as { error?: { description?: string } } | undefined)?.error?.description ?? 'Payment failed.';
      void reportFailure(order.id, description);
      fail(new PaymentFailedError(`${description} You were not charged.`));
    });

    rzp.open();
  });

  if (!settled) {
    // Possibly paid, but unconfirmed inside the window. Never claim success —
    // the webhook will settle it and the entitlement appears on next load.
    return {
      paid: false,
      orderId: order.id,
      reason:
        "We couldn't confirm your payment yet. If you were charged it will be applied automatically within a few minutes.",
    };
  }
  if (settled.status === 'paid') return { paid: true, orderId: order.id };
  return { paid: false, orderId: order.id, reason: settled.failureReason ?? 'Payment failed.' };
}

/** Create an order and run it to completion. */
export async function purchase(
  kind: OrderKind,
  ref: Record<string, unknown>,
  opts: PurchaseOpts = {},
): Promise<PurchaseResult> {
  const res = await apiPost<OrderResponse>('/payments/orders', { kind, ref });
  return completePayment(res, opts);
}

/**
 * Turn whatever `completePayment` threw into copy worth showing. A cancelled
 * checkout is not an error the payer needs apologising for, so it maps to
 * null — callers should simply return to where they were.
 */
export function paymentErrorMessage(e: unknown): string | null {
  if (e instanceof PaymentCancelledError) return null;
  if (e instanceof PaymentFailedError) return e.message;
  return e instanceof Error ? e.message : 'Something went wrong with the payment.';
}
