import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { getApi } from "@/api/client";
import { errorText } from "@/api/errors";
import type { MetricKey } from "@/api/types";
import { Bars, TrendChart } from "@/components/charts";
import { Card, Delta, EmptyState, ErrorState, SkeletonStack } from "@/components/kit";
import { formatDateIST, formatDateTimeIST, formatDelta, formatNumber, formatPercent } from "@/lib/format";
import { toAnalyticsQuery } from "@/lib/filters";
import { cn } from "@/lib/cn";

const FEED: { title: string; metrics: { key: MetricKey; name: string; color: string }[] } = {
  title: "Posts, replies, likes and reposts",
  metrics: [
    { key: "posts", name: "Posts", color: "var(--color-primary)" },
    { key: "replies", name: "Replies", color: "var(--color-ink)" },
    { key: "likes", name: "Likes", color: "var(--color-sky)" },
    { key: "reposts", name: "Reposts", color: "var(--color-muted)" },
  ],
};

const NETWORK: { title: string; metrics: { key: MetricKey; name: string; color: string }[] } = {
  title: "Web Network searches and tool clicks",
  metrics: [
    { key: "wn_searches", name: "Web Network searches", color: "var(--color-primary)" },
    { key: "wn_tool_clicks", name: "Tool clicks", color: "var(--color-ink)" },
  ],
};

export function EngagementPage() {
  const search = useSearch({ from: "/_app" });
  const query = toAnalyticsQuery(search);
  const categories = useQuery({
    queryKey: ["categories", query],
    queryFn: () => getApi().topCategories(query),
  });
  return (
    <div className="grid gap-4">
      <MetricCard title={FEED.title} metrics={FEED.metrics} />
      <DropsSection />
      <MetricCard title={NETWORK.title} metrics={NETWORK.metrics} />
      <Card>
        <h2 className="mb-3 text-sm font-semibold">Top Web Network categories</h2>
        {categories.isPending ? (
          <SkeletonStack />
        ) : categories.isError ? (
          <ErrorState message={errorText(categories.error)} onRetry={() => void categories.refetch()} />
        ) : categories.data.items.length === 0 ? (
          <EmptyState text="No searches in this range." />
        ) : (
          <CategoryList items={categories.data.items} />
        )}
      </Card>
      <p className="text-xs text-muted">Excludes house accounts and staff accounts.</p>
    </div>
  );
}

function MetricCard({
  title,
  metrics,
}: {
  title: string;
  metrics: { key: MetricKey; name: string; color: string }[];
}) {
  const search = useSearch({ from: "/_app" });
  const query = toAnalyticsQuery(search);
  const series = useQuery({
    queryKey: ["engagement", title, query],
    queryFn: async () => {
      const results = await Promise.all(
        metrics.map((metric) => getApi().timeseries({ ...query, metric: metric.key, interval: "day" })),
      );
      const first = results[0]?.points ?? [];
      return first.map((point, index) => {
        const row: Record<string, string | number> = { t: point.t };
        metrics.forEach((metric, metricIndex) => {
          row[metric.key] = results[metricIndex]?.points[index]?.v ?? 0;
        });
        return row;
      });
    },
  });
  return (
    <Card>
      <h2 className="mb-3 text-sm font-semibold">{title}</h2>
      {series.isPending ? (
        <SkeletonStack />
      ) : series.isError ? (
        <ErrorState message={errorText(series.error)} onRetry={() => void series.refetch()} />
      ) : series.data.length === 0 ? (
        <EmptyState text="No points in this range." />
      ) : (
        <TrendChart data={series.data} lines={metrics.map((metric) => ({ key: metric.key, name: metric.name, color: metric.color }))} />
      )}
    </Card>
  );
}

function DropsSection() {
  const search = useSearch({ from: "/_app" });
  const query = toAnalyticsQuery(search);
  const summary = useQuery({
    queryKey: ["drops", "summary", query],
    queryFn: () => getApi().dropsSummary(query),
  });
  const posted = useQuery({
    queryKey: ["drops", "posted", query],
    queryFn: async () => {
      const [account, event] = await Promise.all([
        getApi().timeseries({ ...query, metric: "drops_posted_account", interval: "day" }),
        getApi().timeseries({ ...query, metric: "drops_posted_event", interval: "day" }),
      ]);
      return account.points.map((point, index) => ({
        t: point.t,
        account: point.v,
        event: event.points[index]?.v ?? 0,
      }));
    },
  });
  const views = useQuery({
    queryKey: ["drops", "views", query],
    queryFn: () => getApi().timeseries({ ...query, metric: "drop_views", interval: "day" }),
  });
  const events = useQuery({
    queryKey: ["drops", "events", query.from, query.to, query.platform],
    queryFn: () => getApi().topDropEvents({ from: query.from, to: query.to, platform: query.platform, limit: 5 }),
  });

  if (summary.isPending || summary.isError) {
    return (
      <Card>
        <h2 className="mb-3 text-sm font-semibold">Drops</h2>
        {summary.isPending ? (
          <SkeletonStack />
        ) : (
          <ErrorState message={errorText(summary.error)} onRetry={() => void summary.refetch()} />
        )}
      </Card>
    );
  }

  const data = summary.data;
  const previous = query.compare ? data.previous : undefined;
  const none = data.postedAccount + data.postedEvent + data.views === 0;

  return (
    <section className="grid min-w-0 gap-4">
      <h2 className="text-sm font-semibold">Drops</h2>
      <div className="grid grid-cols-2 gap-3">
        <Stat
          label="Drops posted"
          value={formatNumber(data.postedAccount + data.postedEvent)}
          hint={`${formatNumber(data.postedAccount)} account · ${formatNumber(data.postedEvent)} event`}
          current={data.postedAccount + data.postedEvent}
          previous={previous ? previous.postedAccount + previous.postedEvent : null}
        />
        <Stat label="Drop views" value={formatNumber(data.views)} current={data.views} previous={previous?.views ?? null} />
        <Stat
          label="Watched to the end"
          value={formatPercent(data.completedRate)}
          current={data.completedRate}
          previous={previous?.completedRate ?? null}
        />
        <Stat
          label="Daily users who dropped"
          value={formatPercent(data.dropperShareOfDau)}
          current={data.dropperShareOfDau}
          previous={previous?.dropperShareOfDau ?? null}
        />
        <Stat label="Drop likes" value={formatNumber(data.likes)} current={data.likes} previous={previous?.likes ?? null} />
        <Stat label="Drop replies" value={formatNumber(data.replies)} current={data.replies} previous={previous?.replies ?? null} />
      </div>
      <Card>
        <h3 className="mb-3 text-sm font-semibold">Drops posted per day</h3>
        {posted.isPending ? (
          <SkeletonStack />
        ) : posted.isError ? (
          <ErrorState message={errorText(posted.error)} onRetry={() => void posted.refetch()} />
        ) : none || posted.data.length === 0 ? (
          <EmptyState text="No drops in this period." />
        ) : (
          <Bars
            stacked
            data={posted.data}
            bars={[
              { key: "account", name: "Account drops", color: "var(--color-primary)" },
              { key: "event", name: "Event drops", color: "var(--color-sky)" },
            ]}
          />
        )}
      </Card>
      <Card>
        <h3 className="mb-3 text-sm font-semibold">Drop views per day</h3>
        {views.isPending ? (
          <SkeletonStack />
        ) : views.isError ? (
          <ErrorState message={errorText(views.error)} onRetry={() => void views.refetch()} />
        ) : none || views.data.points.length === 0 ? (
          <EmptyState text="No drops in this period." />
        ) : (
          <TrendChart
            data={views.data.points.map((point) => ({ t: point.t, views: point.v }))}
            lines={[{ key: "views", name: "Drop views", color: "var(--color-primary)" }]}
          />
        )}
      </Card>
      <Card>
        <h3 className="mb-3 text-sm font-semibold">Drop events</h3>
        {data.eventsCreated === 0 ? (
          <EmptyState text="No Drop events in this period." />
        ) : (
          <dl className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            <EventStat label="Events created" value={formatNumber(data.eventsCreated)} />
            <EventStat label="Drops in events" value={formatNumber(data.eventDrops)} />
            <EventStat label="Average people per event" value={formatNumber(data.avgPeoplePerEvent, Number.isInteger(data.avgPeoplePerEvent) ? 0 : 1)} />
          </dl>
        )}
      </Card>
      <Card>
        <h3 className="mb-1 text-sm font-semibold">Top Drop events</h3>
        {events.isPending ? (
          <SkeletonStack />
        ) : events.isError ? (
          <ErrorState message={errorText(events.error)} onRetry={() => void events.refetch()} />
        ) : events.data.items.length === 0 ? (
          <EmptyState text="No Drop events in this period." />
        ) : (
          <ol>
            {events.data.items.map((item) => (
              <li key={item.id} className="border-b border-line py-3 last:border-0">
                <div className="flex items-start justify-between gap-2">
                  <span className="min-w-0 font-medium">{item.name}</span>
                  <span
                    className={cn(
                      "shrink-0 rounded-full px-2 py-0.5 text-xs font-medium",
                      item.status === "live" ? "bg-up-soft text-up" : "bg-bg text-muted",
                    )}
                  >
                    {item.status === "live" ? "Live" : "Ended"}
                  </span>
                </div>
                <p className="num mt-1 text-xs text-muted">
                  {formatNumber(item.drops)} drops · {formatNumber(item.people)} people · {formatNumber(item.views)} views
                </p>
                <p className="mt-1 text-xs text-muted">
                  {item.status === "live" ? `Ends ${formatDateTimeIST(item.endsAt)}` : `Ended ${formatDateIST(item.endsAt)}`}
                </p>
              </li>
            ))}
          </ol>
        )}
      </Card>
    </section>
  );
}

function Stat({
  label,
  value,
  hint,
  current,
  previous,
}: {
  label: string;
  value: string;
  hint?: string;
  current: number;
  previous: number | null;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-line bg-card p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className="num mt-2 text-xl font-semibold">{value}</div>
      {hint ? <p className="mt-1 text-xs text-muted">{hint}</p> : null}
      <div className="mt-1 flex min-h-5 items-center">
        {previous === null ? null : <Delta delta={formatDelta(current, previous)} />}
      </div>
    </div>
  );
}

function EventStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-xs text-muted">{label}</dt>
      <dd className="num mt-1 text-lg font-semibold">{value}</dd>
    </div>
  );
}

function CategoryList({ items }: { items: { name: string; searches: number }[] }) {
  const max = Math.max(...items.map((item) => item.searches), 1);
  return (
    <ol className="grid gap-3">
      {items.map((item) => (
        <li key={item.name}>
          <div className="mb-1 flex justify-between gap-2 text-sm">
            <span className="min-w-0">{item.name}</span>
            <span className="num font-semibold">{formatNumber(item.searches)}</span>
          </div>
          <div className="h-2 rounded-full bg-bg">
            <div className="h-2 rounded-full bg-primary" style={{ width: `${(item.searches / max) * 100}%` }} />
          </div>
        </li>
      ))}
    </ol>
  );
}
