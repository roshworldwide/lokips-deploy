import { type ReactNode } from "react";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { getApi } from "@/api/client";
import { errorText } from "@/api/errors";
import type { Booking } from "@/api/types";
import { Bars } from "@/components/charts";
import { Button, Card, EmptyState, ErrorState, Money, Skeleton, SkeletonStack } from "@/components/kit";
import { BOOKING_STATUS_LABEL, BOOKING_TYPE_LABEL } from "@/lib/labels";
import { formatDateTimeIST, formatNumber } from "@/lib/format";
import { toAnalyticsQuery } from "@/lib/filters";
import { cn } from "@/lib/cn";

export function RevenuePage() {
  const search = useSearch({ from: "/_app" });
  const query = toAnalyticsQuery(search);
  const summary = useQuery({
    queryKey: ["revenue", "summary", query],
    queryFn: () => getApi().revenueSummary(query),
  });
  const dev = useQuery({
    queryKey: ["series", "revenue_dev_help", query],
    queryFn: () => getApi().timeseries({ ...query, metric: "revenue_dev_help", interval: "week" }),
  });
  const instant = useQuery({
    queryKey: ["series", "revenue_instant_help", query],
    queryFn: () => getApi().timeseries({ ...query, metric: "revenue_instant_help", interval: "week" }),
  });
  const bookings = useInfiniteQuery({
    queryKey: ["bookings", query],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => getApi().bookings({ ...query, cursor: pageParam }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = bookings.data?.pages.flatMap((page) => page.items) ?? [];

  const chart =
    dev.data && instant.data
      ? dev.data.points.map((point, index) => ({
          t: point.t,
          dev: Math.round(point.v / 100),
          instant: Math.round((instant.data?.points[index]?.v ?? 0) / 100),
        }))
      : [];

  return (
    <div className="grid gap-4">
      {summary.isPending ? (
        <div className="grid grid-cols-2 gap-3">
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
          <Skeleton className="h-24" />
        </div>
      ) : summary.isError ? (
        <ErrorState message={errorText(summary.error)} onRetry={() => void summary.refetch()} />
      ) : (
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Summary label="Bookings" value={<span className="num">{formatNumber(summary.data.bookings)}</span>} />
          <Summary label="Gross revenue" value={<Money paise={summary.data.grossPaise} />} />
          <Summary label="Lokips share" value={<Money paise={summary.data.lokipsSharePaise} />} />
          <Summary label="Payouts pending" value={<Money paise={summary.data.payoutsPendingPaise} />} />
        </div>
      )}
      <Card>
        <h2 className="mb-3 text-sm font-semibold">Revenue per week</h2>
        {dev.isPending || instant.isPending ? (
          <SkeletonStack />
        ) : dev.isError || instant.isError ? (
          <ErrorState message="Could not load weekly revenue." onRetry={() => { void dev.refetch(); void instant.refetch(); }} />
        ) : chart.length === 0 ? (
          <EmptyState text="No revenue in this range." />
        ) : (
          <Bars
            stacked
            data={chart}
            bars={[
              { key: "dev", name: "Developer Help", color: "var(--color-primary)" },
              { key: "instant", name: "Instant Help", color: "var(--color-ink)" },
            ]}
            formatValue={(value) => `₹${formatNumber(value)}`}
          />
        )}
      </Card>
      <Card>
        <h2 className="mb-3 text-sm font-semibold">Recent bookings</h2>
        {bookings.isPending ? (
          <SkeletonStack />
        ) : bookings.isError ? (
          <ErrorState message={errorText(bookings.error)} onRetry={() => void bookings.refetch()} />
        ) : rows.length === 0 ? (
          <EmptyState text="No bookings yet." />
        ) : (
          <ul className="divide-y divide-line">
            {rows.map((booking) => (
              <li key={booking.id} className="flex items-center justify-between gap-3 py-3">
                <div>
                  <div className="num text-sm font-semibold">{booking.id}</div>
                  <div className="text-xs text-muted">
                    {formatDateTimeIST(booking.at)} · {BOOKING_TYPE_LABEL[booking.type]}
                  </div>
                </div>
                <div className="text-right">
                  <Money paise={booking.amountPaise} className="text-sm" />
                  <div className={cn("text-xs font-medium", statusTone(booking.status))}>{BOOKING_STATUS_LABEL[booking.status]}</div>
                </div>
              </li>
            ))}
          </ul>
        )}
        {bookings.hasNextPage ? (
          <Button className="mt-3 w-full" variant="outline" disabled={bookings.isFetchingNextPage} onClick={() => void bookings.fetchNextPage()}>
            Load more
          </Button>
        ) : null}
      </Card>
      <p className="text-xs text-muted">Excludes house accounts and staff accounts.</p>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: ReactNode }) {
  return (
    <Card>
      <div className="text-xs text-muted">{label}</div>
      <div className="mt-2 text-lg font-semibold">{value}</div>
    </Card>
  );
}

function statusTone(status: Booking["status"]): string {
  if (status === "paid") return "text-up";
  if (status === "refunded") return "text-down";
  return "text-muted";
}
