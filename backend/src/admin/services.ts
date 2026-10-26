/**
 * Mapping Lokips' services onto the admin's two revenue buckets.
 *
 * The spec (sections 4.2 and 6) asks for `revenue_dev_help` and
 * `revenue_instant_help`, and for a booking `type` of `developer_help` or
 * `instant_help`. The database has neither name: `service_bookings.service_id`
 * holds `srv-1` … `srv-10`, priced in `lib/orders.ts`.
 *
 * So the mapping is written out here rather than guessed by a `LIKE` on the id,
 * which is what the first version of this did — and it matched nothing at all,
 * silently filing every rupee under one bucket.
 *
 * The split follows the products: the short paid consultation is the "instant"
 * one, and the build and advisory engagements are "developer help". An id that
 * is not listed falls to `developer_help` rather than vanishing, because a
 * revenue number that silently drops a new service is worse than one filed
 * under the wrong heading — and the Overview must equal the Revenue page.
 */

export type ServiceBucket = 'developer_help' | 'instant_help';

/** Keep in step with `SERVICE_PRICES` in `lib/orders.ts`. */
export const SERVICE_BUCKETS: Record<string, ServiceBucket> = {
  'srv-1': 'instant_help', // Developer Consultation, ₹199 — the quick one
  'srv-2': 'instant_help', // Incorporation Certificate (free)
  'srv-10': 'instant_help', // Mental Health Consultation, ₹10
  'srv-3': 'developer_help', // Startup Consultation
  'srv-4': 'developer_help', // AI for Everyone
  'srv-5': 'developer_help', // Mock Startup Pitch
  'srv-7': 'developer_help', // Pitch Your Project
  'srv-8': 'developer_help', // Full Stack Web Development
  'srv-9': 'developer_help', // Android/iOS Development
};

export function bucketOf(serviceId: string): ServiceBucket {
  return SERVICE_BUCKETS[serviceId] ?? 'developer_help';
}

/** The ids in one bucket, for an `IN (...)` filter. */
export function idsInBucket(bucket: ServiceBucket): string[] {
  return Object.entries(SERVICE_BUCKETS)
    .filter(([, b]) => b === bucket)
    .map(([id]) => id);
}

/**
 * **There is no revenue split in this data model**, and that is a product gap
 * rather than a missing query.
 *
 * Section 6 asks for `lokipsSharePaise` ("the platform fee") and
 * `payoutsPendingPaise` ("what those bookings still owe experts"). Neither
 * exists:
 *
 *  - nothing in the backend defines a platform fee, commission or take rate —
 *    `SERVICE_PRICES` is a flat price list;
 *  - `payouts` has no `order_id` or `booking_id`, so a payout cannot be
 *    attributed to a booking at all, and its statuses are
 *    processing/completed/failed with no `pending`;
 *  - these are Lokips' own services sold at a fixed price, not a marketplace
 *    taking a cut from third-party experts.
 *
 * So `lokipsSharePaise` is reported as the whole gross and
 * `payoutsPendingPaise` as 0, which is what the data actually says today. If
 * Developer Help becomes a marketplace, both need a real fee column and a link
 * from payouts to bookings — inventing a percentage here would put a
 * fabricated number on an investor-facing page.
 */
export const NO_EXPERT_PAYOUTS = true;
