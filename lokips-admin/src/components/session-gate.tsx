import { useEffect, useRef, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getApi } from "@/api/client";
import { ApiError, errorText } from "@/api/errors";
import { ErrorState, Skeleton } from "@/components/kit";
import { getSessionUser, setSessionUser, subscribeSession } from "@/lib/session";
import { useSyncExternalStore } from "react";

function safeRedirect(href: string): string {
  const path = href.startsWith("/") ? href : `/${href}`;
  if (!path.startsWith("/") || path.startsWith("//") || path.startsWith("/login")) return "/";
  return path;
}

export function SessionGate({ children }: { children: ReactNode }) {
  const user = useSyncExternalStore(subscribeSession, getSessionUser, () => null);
  const navigate = useNavigate();
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const href = useRouterState({ select: (state) => state.location.href });
  const sent = useRef(false);
  const me = useQuery({
    queryKey: ["session", "me"],
    queryFn: () => getApi().me(),
    enabled: !user,
    retry: false,
  });

  useEffect(() => {
    if (me.data) setSessionUser(me.data);
  }, [me.data]);

  useEffect(() => {
    if (user) return;
    if (pathname === "/login") return;
    if (!(me.error instanceof ApiError) || me.error.status !== 401) return;
    if (sent.current) return;
    sent.current = true;
    void navigate({ to: "/login", search: { redirect: safeRedirect(href) } });
  }, [me.error, pathname, href, navigate, user]);

  if (!user) {
    if (me.isError && !(me.error instanceof ApiError && me.error.status === 401)) {
      return (
        <div className="grid min-h-dvh place-items-center bg-bg p-4">
          <ErrorState message={errorText(me.error)} onRetry={() => void me.refetch()} />
        </div>
      );
    }
    return (
      <div className="min-h-dvh bg-bg px-4 py-16">
        <div className="mx-auto grid max-w-3xl gap-3">
          <Skeleton className="h-8 w-40" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-40" />
        </div>
      </div>
    );
  }

  return children;
}
