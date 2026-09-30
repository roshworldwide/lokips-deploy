import { apiGet, apiPost } from '@/lib/apiClient';
import { completePayment, type OrderResponse, type PurchaseOpts, type PurchaseResult } from '@/lib/payments';

export interface ApiServiceBooking {
  id: string;
  serviceId: string;
  form: Record<string, unknown>;
  amountInr: number;
  orderId: string | null;
  status: 'pending' | 'paid' | 'completed' | 'cancelled';
  createdAt: number;
}

export interface CreateBookingResponse {
  booking: ApiServiceBooking;
  order?: OrderResponse['order'];
  razorpay: OrderResponse['razorpay'];
}

/** Create a booking. Free services come back without a razorpay block; paid
 * services include one (null in dev, where the order auto-settles). */
export async function createServiceBooking(
  serviceId: string,
  form: Record<string, unknown>,
): Promise<CreateBookingResponse> {
  return apiPost<CreateBookingResponse>('/services/bookings', { serviceId, form });
}

/** A booking with nothing left to pay — free service, or already settled. */
export function bookingIsSettled(res: CreateBookingResponse): boolean {
  return !res.order || res.order.status === 'paid' || !res.razorpay?.orderId || !res.razorpay?.keyId;
}

/**
 * Charge for a booking through Razorpay Checkout.
 *
 * Every paid service modal used to create the booking and then show a mock
 * "Complete Payment" sheet whose UPI / Card / Net-Banking rows all just set
 * `submitted = true` — the razorpay handle the server returned was thrown
 * away, so nobody was ever charged and the booking sat at `pending` forever.
 *
 * Free services (and dev, where the order auto-settles) resolve as paid
 * without opening anything.
 */
export async function payForBooking(res: CreateBookingResponse, opts: PurchaseOpts = {}): Promise<PurchaseResult> {
  if (bookingIsSettled(res)) {
    return { paid: true, orderId: res.order?.id ?? res.booking.id };
  }
  return completePayment({ order: res.order!, razorpay: res.razorpay }, opts);
}

export async function getMyServiceBookings(): Promise<ApiServiceBooking[]> {
  const r = await apiGet<{ bookings: ApiServiceBooking[] }>('/services/bookings/me');
  return r.bookings;
}

export async function getServiceBooking(id: string): Promise<ApiServiceBooking> {
  const r = await apiGet<{ booking: ApiServiceBooking }>(`/services/bookings/${encodeURIComponent(id)}`);
  return r.booking;
}
