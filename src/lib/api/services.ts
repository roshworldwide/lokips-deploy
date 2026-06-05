import { apiGet, apiPost } from '@/lib/apiClient';
import type { OrderResponse } from '@/lib/payments';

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

export async function getMyServiceBookings(): Promise<ApiServiceBooking[]> {
  const r = await apiGet<{ bookings: ApiServiceBooking[] }>('/services/bookings/me');
  return r.bookings;
}

export async function getServiceBooking(id: string): Promise<ApiServiceBooking> {
  const r = await apiGet<{ booking: ApiServiceBooking }>(`/services/bookings/${encodeURIComponent(id)}`);
  return r.booking;
}
