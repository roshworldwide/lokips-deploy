import { useEffect, useState, type ReactNode } from "react";
import { Link, Navigate, useNavigate, useRouterState, useSearch } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Bell,
  ChartNoAxesCombined,
  Heart,
  IndianRupee,
  LayoutDashboard,
  LogOut,
  RefreshCw,
  ScrollText,
  UserRound,
  Users,
} from "lucide-react";
import { getApi, isMockMode } from "@/api/client";
import { MockBanner, Sheet, Button } from "@/components/kit";
import { LokipsMark } from "@/components/lokips-mark";
import { formatDateTimeIST } from "@/lib/format";
import { platformLabel, rangeButtonLabel, rangeLabel, type AppSearch, type RangeKey } from "@/lib/filters";
import { todayKey } from "@/lib/time";
import type { Platform } from "@/api/types";
import { getSessionUser, setSessionUser, subscribeSession, clearMockSignedIn } from "@/lib/session";
import { useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";

const NAV = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/growth", label: "Growth", icon: ChartNoAxesCombined },
  { to: "/engagement", label: "Engagement", icon: Heart },
  { to: "/revenue", label: "Revenue", icon: IndianRupee },
  { to: "/notifications", label: "Notifications", icon: Bell },
] as const;

const MORE = [
  { to: "/activity", label: "Activity log", icon: ScrollText },
  { to: "/team", label: "Team", icon: Users },
  { to: "/account", label: "Account", icon: UserRound },
] as const;

export function useSessionUser() {
  return useSyncExternalStore(subscribeSession, getSessionUser, () => null);
}

export function AppShell({ children }: { children: ReactNode }) {
  const user = useSessionUser();
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const search = useSearch({ from: "/_app" });
  const [menu, setMenu] = useState(false);
  const [warn, setWarn] = useState(false);
  const [left, setLeft] = useState(60);

  useEffect(() => {
    if (!user) return;
    let idle = window.setTimeout(() => setWarn(true), 15 * 60 * 1000);
    const bump = () => {
      if (warn) return;
      window.clearTimeout(idle);
      idle = window.setTimeout(() => setWarn(true), 15 * 60 * 1000);
    };
    const events = ["pointerdown", "keydown"] as const;
    events.forEach((event) => window.addEventListener(event, bump));
    return () => {
      window.clearTimeout(idle);
      events.forEach((event) => window.removeEventListener(event, bump));
    };
  }, [user, warn]);

  useEffect(() => {
    if (!warn) return;
    setLeft(60);
    const timer = window.setInterval(() => {
      setLeft((value) => {
        if (value <= 1) {
          window.clearInterval(timer);
          void signOut(navigate);
          return 0;
        }
        return value - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [warn, navigate]);

  if (!user) return <Navigate to="/login" search={{}} />;

  const analytics = isAnalytics(pathname);
  const title = titleFor(pathname);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[240px_minmax(0,1fr)]">
      <aside className="hidden border-r border-line bg-card lg:flex lg:flex-col">
        <div className="flex items-center gap-2 px-4 py-5">
          <Mark />
          <div>
            <div className="text-sm font-semibold leading-tight">Lokips</div>
            <div className="text-xs text-muted">Admin</div>
          </div>
        </div>
        <nav className="flex flex-1 flex-col gap-1 px-3" aria-label="Primary">
          {NAV.map((item) => (
            <SideLink key={item.to} to={item.to} label={item.label} icon={item.icon} search={search} />
          ))}
          <div className="my-3 border-t border-line" />
          {MORE.map((item) => (
            <SideLink key={item.to} to={item.to} label={item.label} icon={item.icon} search={search} />
          ))}
        </nav>
        <div className="px-4 py-4 text-xs text-muted">
          <div className="font-medium text-ink">{user.name}</div>
          <div className="truncate">{user.email}</div>
        </div>
      </aside>
      <div className="min-w-0">
        {isMockMode() ? <MockBanner /> : null}
        <header
          className={cn(
            "sticky z-30 border-b border-line bg-card/95 px-4 py-3 backdrop-blur",
            isMockMode() ? "top-12" : "top-0",
          )}
        >
          <div className="flex items-center gap-2">
            <div className="lg:hidden">
              <Mark />
            </div>
            <h1 className="min-w-0 flex-1 truncate text-lg font-semibold">{title}</h1>
            <button
              type="button"
              className="grid size-11 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary"
              aria-label="More"
              onClick={() => setMenu(true)}
            >
              {user.name.slice(0, 1)}
            </button>
          </div>
          {analytics ? <Filters search={search} /> : null}
        </header>
        <main className="mx-auto w-full min-w-0 max-w-6xl overflow-x-hidden px-4 py-4 pb-28 lg:pb-10">{children}</main>
      </div>
      <nav
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-card lg:hidden"
        aria-label="Primary"
      >
        {NAV.map((item) => (
          <Link
            key={item.to}
            to={item.to}
            search={search}
            activeOptions={{ exact: item.to === "/" }}
            className="flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-medium text-muted"
            activeProps={{ className: "flex min-h-14 flex-col items-center justify-center gap-0.5 px-1 text-[11px] font-semibold text-primary" }}
          >
            <item.icon className="size-5" aria-hidden="true" />
            {item.label}
          </Link>
        ))}
      </nav>
      <Sheet open={menu} title="More" onClose={() => setMenu(false)}>
        <div className="grid gap-2">
          {MORE.map((item) => (
            <Link
              key={item.to}
              to={item.to}
              search={search}
              className="flex min-h-11 items-center gap-3 rounded-xl px-2 text-sm font-medium"
              onClick={() => setMenu(false)}
            >
              <item.icon className="size-5 text-primary" aria-hidden="true" />
              {item.label}
            </Link>
          ))}
          <button
            type="button"
            className="flex min-h-11 items-center gap-3 rounded-xl px-2 text-sm font-medium text-down"
            onClick={() => {
              setMenu(false);
              void signOut(navigate);
            }}
          >
            <LogOut className="size-5" aria-hidden="true" />
            Sign out
          </button>
        </div>
      </Sheet>
      {warn ? (
        <div className="fixed inset-0 z-50 grid place-items-center bg-ink/40 p-4">
          <div role="dialog" aria-modal="true" aria-labelledby="idle-title" className="w-full max-w-sm rounded-xl border border-line bg-card p-4">
            <h2 id="idle-title" className="text-base font-semibold">
              You'll be signed out in {left} seconds.
            </h2>
            <p className="mt-1 text-sm text-muted">No activity for 15 minutes.</p>
            <Button className="mt-4 w-full" onClick={() => setWarn(false)}>
              Stay signed in
            </Button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function Filters({ search }: { search: AppSearch }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [rangeOpen, setRangeOpen] = useState(false);
  const [platformOpen, setPlatformOpen] = useState(false);
  const updated = useQuery({
    queryKey: ["meta", "updated"],
    queryFn: () => getApi().lastUpdated(),
  });

  function patch(next: Partial<AppSearch>) {
    void navigate({
      to: ".",
      search: (prev) => ({ ...(prev as AppSearch), ...next }),
    });
  }

  const freshness = (
    <div className="flex items-center gap-1 text-xs text-muted">
      <span>{updated.data ? `Updated ${formatDateTimeIST(updated.data.at)}` : "Updated …"}</span>
      <button
        type="button"
        className="grid size-11 place-items-center rounded-xl"
        aria-label="Refresh"
        onClick={() => void queryClient.invalidateQueries()}
      >
        <RefreshCw className="size-4" />
      </button>
    </div>
  );

  return (
    <div className="mt-3">
      <div className="hidden gap-2 lg:grid">
        <div className="flex gap-2 overflow-x-auto pb-1">
          {(["today", "7d", "30d", "90d", "custom"] as RangeKey[]).map((range) => (
            <button
              key={range}
              type="button"
              aria-pressed={search.range === range}
              className={cn(
                "min-h-11 shrink-0 rounded-full border px-3 text-sm",
                search.range === range ? "border-primary bg-primary text-primary-ink" : "border-line bg-card text-ink",
              )}
              onClick={() => patch({ range })}
            >
              {range === "custom" ? rangeButtonLabel({ ...search, range }) : rangeLabel(range)}
            </button>
          ))}
        </div>
        {search.range === "custom" ? <CustomDates search={search} patch={patch} /> : null}
        <div className="flex flex-wrap items-center gap-2">
          <label className="text-xs text-muted">
            Platform
            <select
              className="mt-1 block min-h-11 rounded-xl border border-line bg-card px-2 text-sm text-ink"
              value={search.platform}
              aria-label="Platform"
              onChange={(event) => patch({ platform: event.target.value as Platform })}
            >
              {(["all", "ios", "android", "web"] as Platform[]).map((platform) => (
                <option key={platform} value={platform}>
                  {platform === "all" ? "All platforms" : platformLabel(platform)}
                </option>
              ))}
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={search.compare}
              onChange={(event) => patch({ compare: event.target.checked })}
            />
            Compare to previous period
          </label>
          <div className="ml-auto">{freshness}</div>
        </div>
      </div>
      <div className="grid gap-1 lg:hidden">
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="min-h-11 min-w-0 flex-1 truncate rounded-xl border border-line bg-card px-3 text-sm font-medium"
            onClick={() => setRangeOpen(true)}
          >
            {rangeButtonLabel(search)}
          </button>
          <button
            type="button"
            className="min-h-11 min-w-0 flex-1 truncate rounded-xl border border-line bg-card px-3 text-sm font-medium"
            onClick={() => setPlatformOpen(true)}
          >
            {search.platform === "all" ? "All platforms" : platformLabel(search.platform)}
          </button>
          <label className="flex min-h-11 shrink-0 items-center gap-1.5 text-xs font-medium">
            <input
              type="checkbox"
              className="size-4 accent-primary"
              checked={search.compare}
              aria-label="Compare to previous period"
              onChange={(event) => patch({ compare: event.target.checked })}
            />
            Compare
          </label>
        </div>
        {freshness}
      </div>
      <Sheet open={rangeOpen} title="Date range" onClose={() => setRangeOpen(false)}>
        <div className="grid gap-2">
          {(["today", "7d", "30d", "90d", "custom"] as RangeKey[]).map((range) => (
            <button
              key={range}
              type="button"
              className={cn(
                "min-h-11 rounded-xl border px-3 text-left text-sm font-medium",
                search.range === range ? "border-primary bg-primary-soft text-primary" : "border-line",
              )}
              onClick={() => {
                patch({ range });
                if (range !== "custom") setRangeOpen(false);
              }}
            >
              {rangeLabel(range)}
            </button>
          ))}
          {search.range === "custom" ? <CustomDates search={search} patch={patch} /> : null}
          <Button className="mt-2 w-full" onClick={() => setRangeOpen(false)}>
            Done
          </Button>
        </div>
      </Sheet>
      <Sheet open={platformOpen} title="Platform" onClose={() => setPlatformOpen(false)}>
        <div className="grid gap-2">
          {(["all", "ios", "android", "web"] as Platform[]).map((platform) => (
            <button
              key={platform}
              type="button"
              className={cn(
                "min-h-11 rounded-xl border px-3 text-left text-sm font-medium",
                search.platform === platform ? "border-primary bg-primary-soft text-primary" : "border-line",
              )}
              onClick={() => {
                patch({ platform });
                setPlatformOpen(false);
              }}
            >
              {platform === "all" ? "All platforms" : platformLabel(platform)}
            </button>
          ))}
        </div>
      </Sheet>
    </div>
  );
}

function CustomDates({ search, patch }: { search: AppSearch; patch: (next: Partial<AppSearch>) => void }) {
  const today = todayKey();
  const [from, setFrom] = useState(search.from ?? "");
  const [to, setTo] = useState(search.to ?? "");
  useEffect(() => {
    setFrom(search.from ?? "");
    setTo(search.to ?? "");
  }, [search.from, search.to]);
  const invalid = Boolean(from && to && to < from);
  function commit(nextFrom: string, nextTo: string) {
    setFrom(nextFrom);
    setTo(nextTo);
    if (!nextFrom || !nextTo || nextTo < nextFrom || nextFrom > today || nextTo > today) return;
    patch({ range: "custom", from: nextFrom, to: nextTo });
  }
  return (
    <div className="grid gap-2">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-muted">
          From
          <input
            type="date"
            max={today}
            className="mt-1 min-h-11 w-full rounded-xl border border-line bg-card px-2 text-sm text-ink"
            value={from}
            onChange={(event) => commit(event.target.value, to)}
          />
        </label>
        <label className="text-xs text-muted">
          To
          <input
            type="date"
            min={from || undefined}
            max={today}
            className="mt-1 min-h-11 w-full rounded-xl border border-line bg-card px-2 text-sm text-ink"
            value={to}
            onChange={(event) => commit(from, event.target.value)}
          />
        </label>
      </div>
      {invalid ? <p className="text-xs text-down">The end date can't be before the start date.</p> : null}
    </div>
  );
}

function SideLink({
  to,
  label,
  icon: Icon,
  search,
}: {
  to: (typeof NAV)[number]["to"] | (typeof MORE)[number]["to"];
  label: string;
  icon: typeof LayoutDashboard;
  search: AppSearch;
}) {
  return (
    <Link
      to={to}
      search={search}
      activeOptions={{ exact: to === "/" }}
      className="flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm font-medium text-muted"
      activeProps={{ className: "flex min-h-11 items-center gap-3 rounded-xl bg-primary-soft px-3 text-sm font-semibold text-primary" }}
    >
      <Icon className="size-4" aria-hidden="true" />
      {label}
    </Link>
  );
}

function Mark() {
  return <LokipsMark />;
}

async function signOut(navigate: ReturnType<typeof useNavigate>) {
  try {
    await getApi().logout();
  } catch {
    /* still clear the in-memory session */
  }
  clearMockSignedIn();
  setSessionUser(null);
  await navigate({ to: "/login", search: {} });
}

function isAnalytics(path: string): boolean {
  if (path === "/" || path === "/growth" || path === "/engagement" || path === "/revenue") return true;
  return /^\/notifications\/automations\/(?!new$)[^/]+\/?$/.test(path);
}

function titleFor(path: string): string {
  if (path === "/") return "Overview";
  if (path.startsWith("/growth")) return "Growth";
  if (path.startsWith("/engagement")) return "Engagement";
  if (path.startsWith("/revenue")) return "Revenue";
  if (path.includes("/templates/")) return "Template";
  if (path.endsWith("/automations/new")) return "New automation";
  if (path.endsWith("/edit")) return "Edit automation";
  if (/\/automations\/[^/]+$/.test(path)) return "Automation";
  if (path.endsWith("/campaigns/new")) return "New campaign";
  if (path.includes("/campaigns/")) return "Campaign";
  if (path.startsWith("/notifications")) return "Notifications";
  if (path.startsWith("/activity")) return "Activity log";
  if (path.startsWith("/team")) return "Team";
  if (path.startsWith("/account")) return "Account";
  return "Lokips Admin";
}
