import { useState } from "react";
import { useSyncExternalStore } from "react";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getApi } from "@/api/client";
import { errorText } from "@/api/errors";
import { Button, Card, Dialog, EmptyState, ErrorState, inputClass, SkeletonStack } from "@/components/kit";
import { formatDateTimeIST } from "@/lib/format";
import type { AppSearch } from "@/lib/filters";
import { clearMockSignedIn, getSessionUser, setSessionUser, subscribeSession } from "@/lib/session";
import { deviceName } from "@/lib/device";

export function ActivityPage() {
  const search = useSearch({ from: "/_app" });
  const navigate = useNavigate();
  const team = useQuery({ queryKey: ["team"], queryFn: () => getApi().team() });
  const list = useInfiniteQuery({
    queryKey: ["activity", search.actor ?? "", search.type ?? ""],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) => getApi().activity({ cursor: pageParam, actor: search.actor, type: search.type }),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  });
  const rows = list.data?.pages.flatMap((page) => page.items) ?? [];

  function patch(nextSearch: Partial<AppSearch>) {
    void navigate({ to: "/activity", search: (prev) => ({ ...(prev as AppSearch), ...nextSearch }) });
  }

  return (
    <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-2">
        <label className="text-xs text-muted">
          Person
          <select
            className={`${inputClass} mt-1`}
            aria-label="Filter by person"
            value={search.actor ?? ""}
            onChange={(event) => patch({ actor: event.target.value || undefined })}
          >
            <option value="">Everyone</option>
            {(team.data?.items ?? []).map((member) => (
              <option key={member.id} value={member.name}>
                {member.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-muted">
          Type
          <select
            className={`${inputClass} mt-1`}
            aria-label="Filter by type"
            value={search.type ?? ""}
            onChange={(event) => patch({ type: event.target.value || undefined })}
          >
            <option value="">All types</option>
            <option value="template">Templates</option>
            <option value="automation">Automations</option>
            <option value="campaign">Campaigns</option>
            <option value="rules">Rules</option>
            <option value="team">Team</option>
          </select>
        </label>
      </div>
      {list.isPending ? (
        <SkeletonStack />
      ) : list.isError ? (
        <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState text="No activity for this filter." />
      ) : (
        <ul className="grid gap-2">
          {rows.map((item) => (
            <li key={item.id} className="rounded-xl border border-line bg-card p-4">
              <p className="text-sm">
                <span className="font-semibold">{item.actor}</span> {item.action} <span className="font-medium">{item.target}</span>
              </p>
              <p className="mt-1 text-xs text-muted">{formatDateTimeIST(item.at)}</p>
            </li>
          ))}
        </ul>
      )}
      {list.hasNextPage ? (
        <Button variant="outline" disabled={list.isFetchingNextPage} onClick={() => void list.fetchNextPage()}>
          Load more
        </Button>
      ) : null}
    </div>
  );
}

export function TeamPage() {
  const user = useSyncExternalStore(subscribeSession, getSessionUser, () => null);
  const team = useQuery({ queryKey: ["team"], queryFn: () => getApi().team() });
  const queryClient = useQueryClient();
  const [email, setEmail] = useState("");
  const [note, setNote] = useState("");
  const [removeId, setRemoveId] = useState<string | null>(null);
  const invite = useMutation({
    mutationFn: () => getApi().invite({ email }),
    onSuccess: async () => {
      setEmail("");
      setNote("Invite sent.");
      await queryClient.invalidateQueries({ queryKey: ["team"] });
    },
  });
  const remove = useMutation({
    mutationFn: (id: string) => getApi().removeMember(id),
    onSuccess: async () => {
      setRemoveId(null);
      await queryClient.invalidateQueries({ queryKey: ["team"] });
    },
  });
  if (team.isPending) return <SkeletonStack />;
  if (team.isError) return <ErrorState message={errorText(team.error)} onRetry={() => void team.refetch()} />;
  return (
    <div className="grid gap-4">
      <form
        className="grid gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          setNote("");
          invite.mutate();
        }}
      >
        <label className="text-sm font-medium" htmlFor="invite-email">
          Invite by email
          <input id="invite-email" type="email" required className={`${inputClass} mt-1`} value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        {invite.isError ? <p className="text-sm text-down">{errorText(invite.error)}</p> : null}
        {note ? <p className="text-sm text-up">{note}</p> : null}
        <Button type="submit" disabled={invite.isPending}>
          Invite
        </Button>
      </form>
      {team.data.items.length === 0 ? <EmptyState text="No one is on the team yet." /> : null}
      <ul className="grid gap-2">
        {team.data.items.map((member) => (
          <li key={member.id} className="flex items-center justify-between gap-3 rounded-xl border border-line bg-card p-4">
            <div>
              <div className="font-semibold">{member.name}</div>
              <div className="text-sm text-muted">{member.email}</div>
              <div className="text-xs text-muted">Last active {formatDateTimeIST(member.lastActiveAt)}</div>
            </div>
            {member.id === user?.id ? (
              <span className="text-sm font-medium text-muted">You</span>
            ) : (
              <Button variant="outline" onClick={() => setRemoveId(member.id)}>
                Remove
              </Button>
            )}
          </li>
        ))}
      </ul>
      <Dialog open={Boolean(removeId)} title="Remove this person?" onClose={() => setRemoveId(null)}>
        <p className="text-sm text-muted">They will lose access to Lokips Admin.</p>
        <div className="mt-4 flex gap-2">
          <Button variant="outline" onClick={() => setRemoveId(null)}>
            Cancel
          </Button>
          <Button variant="danger" disabled={remove.isPending} onClick={() => removeId && remove.mutate(removeId)}>
            Remove
          </Button>
        </div>
      </Dialog>
    </div>
  );
}

export function AccountPage() {
  const navigate = useNavigate();
  const user = useSyncExternalStore(subscribeSession, getSessionUser, () => null);
  const me = useQuery({ queryKey: ["me"], queryFn: () => getApi().me() });
  const sessions = useQuery({ queryKey: ["sessions"], queryFn: () => getApi().sessions() });
  const queryClient = useQueryClient();
  const [error, setError] = useState("");
  const email = user?.email ?? me.data?.email ?? "";

  async function revoke(id: string, current: boolean) {
    setError("");
    try {
      await getApi().revokeSession(id);
      if (current) {
        setSessionUser(null);
        clearMockSignedIn();
        await navigate({ to: "/login", search: {} });
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ["sessions"] });
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function revokeAll() {
    setError("");
    try {
      await getApi().revokeAllSessions();
      await getApi().logout();
      setSessionUser(null);
      clearMockSignedIn();
      await navigate({ to: "/login", search: {} });
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <div className="grid gap-4">
      <Card>
        <div className="text-xs text-muted">Email</div>
        <div className="font-semibold">{email || "—"}</div>
        <div className="mt-3 text-xs text-muted">Two-step verification</div>
        <div className="font-semibold">On</div>
        <p className="mt-1 text-xs text-muted">Required for every sign-in, with an authenticator code or a passkey.</p>
      </Card>
      <PasskeysCard />
      <Card>
        <h2 className="mb-3 text-sm font-semibold">Active sessions</h2>
        {sessions.isPending ? (
          <SkeletonStack />
        ) : sessions.isError ? (
          <ErrorState message={errorText(sessions.error)} onRetry={() => void sessions.refetch()} />
        ) : sessions.data.items.length === 0 ? (
          <EmptyState text="No active sessions." />
        ) : (
          <ul className="grid gap-3">
            {sessions.data.items.map((session) => (
              <li key={session.id} className="flex items-center justify-between gap-3">
                <div>
                  <div className="text-sm font-semibold">
                    {session.device}
                    {session.current ? " · This device" : ""}
                  </div>
                  <div className="text-xs text-muted">
                    {session.location} · {formatDateTimeIST(session.lastActiveAt)}
                  </div>
                </div>
                <Button variant="outline" onClick={() => void revoke(session.id, session.current)}>
                  Sign out
                </Button>
              </li>
            ))}
          </ul>
        )}
        {error ? <p className="mt-3 text-sm text-down">{error}</p> : null}
        <Button className="mt-4" variant="danger" onClick={() => void revokeAll()}>
          Sign out everywhere
        </Button>
      </Card>
    </div>
  );
}

/**
 * Passkeys — spec section 10.2.
 *
 * Adding one needs a session less than 10 minutes old (section 2.4), which the
 * server enforces with a 403. That is surfaced as the server's own sentence
 * ("Sign in again to add a passkey.") rather than translated here, because the
 * person has to know the fix, not the rule.
 */
function PasskeysCard() {
  const queryClient = useQueryClient();
  const list = useQuery({ queryKey: ["passkeys"], queryFn: () => getApi().passkeys() });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function add() {
    setBusy(true);
    setError("");
    try {
      await getApi().addPasskey(deviceName());
      await queryClient.invalidateQueries({ queryKey: ["passkeys"] });
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  async function remove(id: string) {
    setError("");
    try {
      await getApi().removePasskey(id);
      await queryClient.invalidateQueries({ queryKey: ["passkeys"] });
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <Card>
      <h2 className="mb-3 text-sm font-semibold">Passkeys</h2>
      {list.isPending ? (
        <SkeletonStack />
      ) : list.isError ? (
        <ErrorState message={errorText(list.error)} onRetry={() => void list.refetch()} />
      ) : list.data.items.length === 0 ? (
        <EmptyState text="No passkeys yet." />
      ) : (
        <ul className="grid gap-3">
          {list.data.items.map((passkey) => (
            <li key={passkey.id} className="flex items-center justify-between gap-3">
              <div>
                <div className="text-sm font-semibold">{passkey.name}</div>
                <div className="text-xs text-muted">
                  Added {formatDateTimeIST(passkey.createdAt)}
                  {passkey.lastUsedAt ? ` · Last used ${formatDateTimeIST(passkey.lastUsedAt)}` : " · Never used"}
                </div>
              </div>
              <Button variant="outline" onClick={() => void remove(passkey.id)}>
                Remove
              </Button>
            </li>
          ))}
        </ul>
      )}
      {error ? <p className="mt-3 text-sm text-down">{error}</p> : null}
      <Button className="mt-4" variant="outline" disabled={busy} onClick={() => void add()}>
        {busy ? "Adding…" : "Add a passkey"}
      </Button>
      <p className="mt-2 text-xs text-muted">
        A passkey signs you in with Face ID or your fingerprint, and counts as both steps.
      </p>
    </Card>
  );
}
