import { useEffect, useRef, type ReactNode } from "react";
import { useNavigate, useRouterState } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getApi } from "@/api/client";
import { ApiError, errorText, isUnreachable } from "@/api/errors";
import { Button, ErrorState, Skeleton } from "@/components/kit";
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
      /**
       * A dead end, before this.
       *
       * The redirect above only fires on a 401. When the API is unreachable —
       * not deployed yet, DNS wrong, an outage — `me()` rejects with a
       * TypeError instead, so nothing redirected and this screen offered a
       * Retry button and nothing else. No way to reach /login, which is the
       * one page that does not need the API to render.
       *
       * Keep the diagnosis, add the exit.
       */
      return (
        <div className="grid min-h-dvh place-items-center bg-bg p-4">
          <div className="w-full max-w-sm">
            <ErrorState message={errorText(me.error)} onRetry={() => void me.refetch()} />
            {isUnreachable(me.error) ? (
              <p className="mt-3 text-center text-xs text-muted">
                The portal is running, but its API isn't answering. This usually
                means the backend hasn't been deployed yet.
              </p>
            ) : null}
            <Button
              className="mt-3 w-full"
              variant="outline"
              onClick={() => void navigate({ to: "/login", search: {} })}
            >
              Go to sign in
            </Button>
          </div>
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
