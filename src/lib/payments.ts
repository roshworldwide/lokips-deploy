import { apiGet, apiPost } from '@/lib/apiClient';

/**
 * Thin Razorpay Checkout wrapper. The backend computes amounts and grants
 * entitlements only on a verified webhook (production). In dev
 * (PAYMENTS_ENABLED=false) the order comes back already `paid`, so the whole
 * flow resolves immediately without opening Checkout.
 */

export type OrderKind = 'premium' | 'job_credits' | 'ads';

export interface ApiOrder {
  id: string;
  kind: string;
  amountInr: number;
  currency: string;
  status: 'created' | 'paid' | 'failed' | 'refunded';
  provider: string;
  providerOrderId: string | null;
  createdAt: number;
  paidAt: number | null;
}

export interface OrderResponse {
  order: ApiOrder;
  razorpay: { keyId: string | null; orderId: string | null; amount: number; currency: string } | null;
}

export interface PurchaseResult {
  paid: boolean;
  orderId: string;
}

interface RazorpayCtor {
  new (opts: Record<string, unknown>): { open: () => void; on: (e: string, cb: () => void) => void };
}
declare global {
  interface Window {
    Razorpay?: RazorpayCtor;
  }
}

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
    s.src = 'https://checkout.razorpay.com/v1/checkout.js';
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.body.appendChild(s);
  });
}

async function pollOrder(orderId: string, timeoutMs = 90_000): Promise<boolean> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    const r = await apiGet<{ order: { status: string } }>(`/payments/orders/${encodeURIComponent(orderId)}`);
    if (r.order.status === 'paid') return true;
    if (r.order.status === 'failed') return false;
    await new Promise((res) => setTimeout(res, 2000));
  }
  return false;
}

export interface PurchaseOpts {
  name?: string;
  email?: string;
  description?: string;
}

/** Complete an already-created order (e.g. returned by /premium/subscribe). */
export async function completePayment(res: OrderResponse, opts: PurchaseOpts = {}): Promise<PurchaseResult> {
  const { order, razorpay } = res;
  if (order.status === 'paid' || !razorpay || !razorpay.orderId || !razorpay.keyId) {
    return { paid: order.status === 'paid', orderId: order.id };
  }
  const loaded = await loadRazorpay();
  if (!loaded || !window.Razorpay) {
    throw new Error('Could not load the payment gateway. Please try again.');
  }
  const paid = await new Promise<boolean>((resolve, reject) => {
    const rzp = new window.Razorpay!({
      key: razorpay.keyId,
      order_id: razorpay.orderId,
      amount: razorpay.amount,
      currency: razorpay.currency,
      name: 'Lokips',
      description: opts.description ?? order.kind,
      prefill: { name: opts.name, email: opts.email },
      theme: { color: '#1D9BF0' },
      // Server webhook is the source of truth — poll the order until it settles.
      handler: () => {
        pollOrder(order.id).then(resolve).catch(() => resolve(false));
      },
      modal: { ondismiss: () => resolve(false) },
    });
    rzp.on('payment.failed', () => reject(new Error('Payment failed. You were not charged.')));
    rzp.open();
  });
  return { paid, orderId: order.id };
}

/** Create an order and run it to completion. */
export async function purchase(kind: OrderKind, ref: Record<string, unknown>, opts: PurchaseOpts = {}): Promise<PurchaseResult> {
  const res = await apiPost<OrderResponse>('/payments/orders', { kind, ref });
  return completePayment(res, opts);
}
