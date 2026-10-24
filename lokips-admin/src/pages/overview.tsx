import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { getApi } from "@/api/client";
import type { Kpi, MetricKey } from "@/api/types";
import { Bars, Spark, TrendChart } from "@/components/charts";
import { Card, Delta, EmptyState, ErrorState, Sheet, SkeletonStack } from "@/components/kit";
import { errorText } from "@/api/errors";
import { formatDelta, formatInr, formatInrShort, formatNumber, formatPercent } from "@/lib/format";
import { toAnalyticsQuery } from "@/lib/filters";

const SERIES: Partial<Record<string, MetricKey>> = {
  dau: "dau",
  wau: "wau",
  mau: "mau",
  signups: "signups",
  posts_per_day: "posts",
  drops_posted: "drops_posted",
  wn_searches: "wn_searches",
  bookings: "bookings",
};

export function OverviewPage() {
  const search = useSearch({ from: "/_app" });
  const query = toAnalyticsQuery(search);
  const overview = useQuery({
    queryKey: ["overview", query],
    queryFn: () => getApi().overview(query),
  });
  const dau = useQuery({
    queryKey: ["series", "dau", query],
    queryFn: () => getApi().timeseries({ ...query, metric: "dau", interval: "day" }),
  });
  const wau = useQuery({
    queryKey: ["series", "wau", query],
    queryFn: () => getApi().timeseries({ ...query, metric: "wau", interval: "day" }),
  });
  const signups = useQuery({
    queryKey: ["series", "signups", query],
    queryFn: () => getApi().timeseries({ ...query, metric: "signups", interval: "day" }),
  });
  const [open, setOpen] = useState<Kpi | null>(null);

  if (overview.isPending) return <SkeletonStack />;
  if (overview.isError) return <ErrorState message={errorText(overview.error)} onRetry={() => void overview.refetch()} />;
  if (!overview.data.kpis.length) return <EmptyState text="No metrics for this range yet." />;

  const active = mergeSeries(dau.data?.points ?? [], wau.data?.points ?? [], dau.data?.previous, wau.data?.previous);
  const signupBars = (signups.data?.points ?? []).map((point, index) => ({
    t: point.t,
    signups: point.v,
    previous: signups.data?.previous?.[index]?.v ?? 0,
  }));

  return (
    <div className="grid gap-4">
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {overview.data.kpis.map((kpi) => (
          <div
            key={kpi.key}
            role="button"
            tabIndex={0}
            className="rounded-xl border border-line bg-card p-4 text-left"
            onClick={() => setOpen(kpi)}
            onKeyDown={(event) => {
              if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();
                setOpen(kpi);
              }
            }}
          >
            <div className="text-xs text-muted">{kpi.label}</div>
            <div className="mt-2 min-h-8 text-xl font-semibold">
              {kpi.value === null ? <span className="text-sm font-medium text-muted">Not live yet</span> : <KpiValue kpi={kpi} />}
            </div>
            <div className="mt-1 flex min-h-5 items-center">
              {kpi.value !== null && kpi.previous !== null ? (
                <Delta delta={formatDelta(kpi.value, kpi.previous)} />
              ) : (
                <span className="text-xs text-muted">No comparison</span>
              )}
            </div>
            <div className="mt-2">
              <Spark data={kpi.spark} />
            </div>
          </div>
        ))}
      </div>
      <p className="text-xs text-muted">Excludes house accounts and staff accounts.</p>
      <Card>
        <h2 className="mb-3 text-sm font-semibold">Daily and weekly active users</h2>
        {dau.isPending || wau.isPending ? (
          <SkeletonStack />
        ) : dau.isError || wau.isError ? (
          <ErrorState message="Could not load the active user chart." onRetry={() => { void dau.refetch(); void wau.refetch(); }} />
        ) : active.length === 0 ? (
          <EmptyState text="No active user points in this range." />
        ) : (
          <TrendChart
            data={active}
            lines={[
              { key: "dau", name: "Daily active users", color: "var(--color-primary)" },
              { key: "wau", name: "Weekly active users", color: "var(--color-ink)" },
              ...(query.compare
                ? [
                    { key: "dauPrev", name: "Previous period", color: "var(--color-muted)", dashed: true },
                    { key: "wauPrev", name: "Previous period", color: "var(--color-muted)", dashed: true },
                  ]
                : []),
            ]}
          />
        )}
      </Card>
      <Card>
        <h2 className="mb-3 text-sm font-semibold">New signups per day</h2>
        {signups.isPending ? (
          <SkeletonStack />
        ) : signups.isError ? (
          <ErrorState message={errorText(signups.error)} onRetry={() => void signups.refetch()} />
        ) : signupBars.length === 0 ? (
          <EmptyState text="No signups in this range." />
        ) : (
          <Bars
            data={signupBars}
            bars={[
              { key: "signups", name: "This period", color: "var(--color-primary)" },
              ...(query.compare ? [{ key: "previous", name: "Previous period", color: "var(--color-muted)" }] : []),
            ]}
          />
        )}
      </Card>
      <KpiSheet kpi={open} onClose={() => setOpen(null)} />
    </div>
  );
}

function KpiValue({ kpi }: { kpi: Kpi }) {
  if (kpi.value === null) return null;
  if (kpi.format === "inr" && kpi.value !== null) return <span className="num">{formatInrShort(kpi.value)}</span>;
  if (kpi.format === "percent") return <span className="num">{formatPercent(kpi.value)}</span>;
  return <span className="num">{formatNumber(kpi.value)}</span>;
}

function KpiSheet({ kpi, onClose }: { kpi: Kpi | null; onClose: () => void }) {
  const search = useSearch({ from: "/_app" });
  const query = toAnalyticsQuery(search);
  const metric = kpi ? SERIES[kpi.key] : undefined;
  const revenue = kpi?.key === "service_revenue";
  const drops = kpi?.key === "drops_posted";
  const series = useQuery({
    queryKey: ["sheet", kpi?.key, query],
    enabled: Boolean(kpi && (metric || revenue || drops)),
    queryFn: async () => {
      if (drops) {
        const [account, event] = await Promise.all([
          getApi().timeseries({ ...query, metric: "drops_posted_account", interval: "day" }),
          getApi().timeseries({ ...query, metric: "drops_posted_event", interval: "day" }),
        ]);
        return account.points.map((point, index) => ({
          t: point.t,
          account: point.v,
          event: event.points[index]?.v ?? 0,
        }));
      }
      if (revenue) {
        const [dev, instant] = await Promise.all([
          getApi().timeseries({ ...query, metric: "revenue_dev_help", interval: "day" }),
          getApi().timeseries({ ...query, metric: "revenue_instant_help", interval: "day" }),
        ]);
        return dev.points.map((point, index) => ({
          t: point.t,
          value: (point.v + (instant.points[index]?.v ?? 0)) / 100,
        }));
      }
      if (!metric) return [];
      const result = await getApi().timeseries({ ...query, metric, interval: "day" });
      return result.points.map((point) => ({ t: point.t, value: point.v }));
    },
  });
  return (
    <Sheet open={Boolean(kpi)} title={kpi?.label ?? "Metric"} onClose={onClose}>
      {kpi ? (
        <div className="grid gap-3">
          <div className="text-2xl font-semibold">
            {kpi.format === "inr" && kpi.value !== null ? <span className="num">{formatInr(kpi.value)}</span> : <KpiValue kpi={kpi} />}
          </div>
          {kpi.value === null ? <p className="text-sm text-muted">Not live yet</p> : null}
          {!metric && !revenue && !drops ? (
            <p className="text-sm text-muted">Showing the sparkline from the card. A daily series is not published for this metric.</p>
          ) : series.isPending ? (
            <SkeletonStack />
          ) : series.isError ? (
            <ErrorState message={errorText(series.error)} onRetry={() => void series.refetch()} />
          ) : drops ? (
            <TrendChart
              data={series.data ?? []}
              lines={[
                { key: "account", name: "Account drops", color: "var(--color-primary)" },
                { key: "event", name: "Event drops", color: "var(--color-sky)" },
              ]}
            />
          ) : (
            <TrendChart
              data={series.data ?? []}
              lines={[{ key: "value", name: kpi.label, color: "var(--color-primary)" }]}
              formatValue={
                kpi.format === "percent"
                  ? (value) => formatPercent(value)
                  : kpi.format === "inr"
                    ? (value) => formatNumber(value)
                    : undefined
              }
            />
          )}
        </div>
      ) : null}
    </Sheet>
  );
}

function mergeSeries(
  dau: { t: string; v: number }[],
  wau: { t: string; v: number }[],
  dauPrev?: { t: string; v: number }[],
  wauPrev?: { t: string; v: number }[],
) {
  return dau.map((point, index) => ({
    t: point.t,
    dau: point.v,
    wau: wau[index]?.v ?? 0,
    dauPrev: dauPrev?.[index]?.v ?? 0,
    wauPrev: wauPrev?.[index]?.v ?? 0,
  }));
}
