import { useQuery } from "@tanstack/react-query";
import { useSearch } from "@tanstack/react-router";
import { getApi } from "@/api/client";
import { errorText } from "@/api/errors";
import { Card, EmptyState, ErrorState, SkeletonStack } from "@/components/kit";
import { formatDateIST, formatNumber, formatPercent } from "@/lib/format";
import { toAnalyticsQuery } from "@/lib/filters";

export function GrowthPage() {
  const search = useSearch({ from: "/_app" });
  const query = toAnalyticsQuery(search);
  const retention = useQuery({ queryKey: ["retention", query], queryFn: () => getApi().retention(query) });
  const funnel = useQuery({ queryKey: ["funnel", query], queryFn: () => getApi().funnel(query) });
  const split = useQuery({ queryKey: ["split", query], queryFn: () => getApi().platformSplit(query) });

  return (
    <div className="grid min-w-0 gap-4">
      <Card>
        <h2 className="text-sm font-semibold">Retention cohorts</h2>
        <p className="mb-3 text-xs text-muted">Share of each signup week still active, week 0 to week 8.</p>
        {retention.isPending ? (
          <SkeletonStack />
        ) : retention.isError ? (
          <ErrorState message={errorText(retention.error)} onRetry={() => void retention.refetch()} />
        ) : retention.data.cohorts.length === 0 ? (
          <EmptyState text="No signup cohorts in this range." />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-separate border-spacing-0 text-sm">
              <thead>
                <tr>
                  <th className="sticky left-0 z-10 bg-card px-2 py-2 text-left font-medium text-muted">Signup week</th>
                  <th className="px-2 py-2 text-right font-medium text-muted">Size</th>
                  {Array.from({ length: 9 }, (_, week) => (
                    <th key={week} className="px-2 py-2 text-right font-medium text-muted">
                      W{week}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {retention.data.cohorts.map((cohort) => (
                  <tr key={cohort.week}>
                    <th className="sticky left-0 z-10 bg-card px-2 py-2 text-left font-medium">{formatDateIST(cohort.week)}</th>
                    <td className="num px-2 py-2 text-right">{formatNumber(cohort.size)}</td>
                    {Array.from({ length: 9 }, (_, week) => {
                      const pct = cohort.pct[week];
                      if (pct === undefined) {
                        return (
                          <td key={week} className="px-2 py-2 text-right text-muted">
                            —
                          </td>
                        );
                      }
                      return (
                        <td key={week} className="p-1">
                          <div
                            className="num rounded-md px-2 py-2 text-right text-xs font-semibold"
                            style={{
                              backgroundColor: `color-mix(in srgb, var(--color-primary) ${Math.max(8, Math.min(88, pct))}%, white)`,
                              color: pct > 55 ? "var(--color-primary-ink)" : "var(--color-ink)",
                            }}
                          >
                            {formatNumber(pct, 1)}%
                          </div>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      <Card>
        <h2 className="mb-3 text-sm font-semibold">Signup funnel</h2>
        {funnel.isPending ? (
          <SkeletonStack />
        ) : funnel.isError ? (
          <ErrorState message={errorText(funnel.error)} onRetry={() => void funnel.refetch()} />
        ) : funnel.data.steps.every((step) => step.count === 0) ? (
          <EmptyState text="No signups in this range." />
        ) : (
          <div className="grid gap-3">
            {funnel.data.steps.map((step, index) => {
              const first = funnel.data.steps[0]?.count || 1;
              const prev = index === 0 ? step.count : funnel.data.steps[index - 1]?.count || 0;
              const width = Math.max(6, Math.round((step.count / first) * 100));
              const conv = index === 0 || prev === 0 ? null : step.count / prev;
              return (
                <div key={step.key}>
                  <div className="mb-1 flex items-baseline justify-between gap-2 text-sm">
                    <span>{step.label}</span>
                    <span className="num font-semibold">
                      {formatNumber(step.count)}
                      {conv !== null ? <span className="ml-2 text-xs font-medium text-muted">{formatPercent(conv, 0)} of previous</span> : null}
                    </span>
                  </div>
                  <div className="h-3 rounded-full bg-bg">
                    <div className="h-3 rounded-full bg-primary" style={{ width: `${width}%` }} />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>
      <Card>
        <h2 className="mb-3 text-sm font-semibold">Platform split</h2>
        {split.isPending ? (
          <SkeletonStack />
        ) : split.isError ? (
          <ErrorState message={errorText(split.error)} onRetry={() => void split.refetch()} />
        ) : split.data.ios + split.data.android + split.data.web === 0 ? (
          <EmptyState text="No active users in this range." />
        ) : (
          <PlatformBar ios={split.data.ios} android={split.data.android} web={split.data.web} />
        )}
      </Card>
      <p className="text-xs text-muted">Excludes house accounts and staff accounts.</p>
    </div>
  );
}

function PlatformBar({ ios, android, web }: { ios: number; android: number; web: number }) {
  const total = ios + android + web || 1;
  const parts = [
    { label: "iOS", value: ios, className: "bg-primary" },
    { label: "Android", value: android, className: "bg-ink" },
    { label: "Web", value: web, className: "bg-muted" },
  ];
  return (
    <div>
      <div className="flex h-8 overflow-hidden rounded-full" aria-hidden="true">
        {parts.map((part) => (
          <div key={part.label} className={part.className} style={{ width: `${(part.value / total) * 100}%` }} />
        ))}
      </div>
      <ul className="mt-3 grid gap-2">
        {parts.map((part) => (
          <li key={part.label} className="flex items-center justify-between text-sm">
            <span className="flex items-center gap-2">
              <span className={`size-3 rounded-sm ${part.className}`} aria-hidden="true" />
              {part.label}
            </span>
            <span className="num font-semibold">
              {formatNumber(part.value)} · {formatPercent(part.value / total, 0)}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
