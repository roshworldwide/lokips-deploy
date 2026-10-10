import { useCallback, useEffect, useMemo, useState } from "react";
import { createCard, explainError, getMe, isApiError, listActive, takeDown } from "@/api";
import { CardForm } from "@/components/CardForm";
import { ConfirmDialog } from "@/components/ConfirmDialog";
import { ConnectModal } from "@/components/ConnectModal";
import { Header } from "@/components/Header";
import { LayoutBanner } from "@/components/LayoutBanner";
import { LiveNow } from "@/components/LiveNow";
import { PhonePreview } from "@/components/PhonePreview";
import { RecentList } from "@/components/RecentList";
import { SqlFallback } from "@/components/SqlFallback";
import { Toast } from "@/components/Toast";
import { TokenGate } from "@/components/TokenGate";
import { buildInsert } from "@/sql";
import { SLOTS, defaultDraft, draftFromInput, isSlot } from "@/slots";
import { clearToken, pushRecent, readRecent, readToken, writeToken } from "@/storage";
import type { ActiveCard, Draft, RecentEntry, Slot } from "@/types";
import { prepare } from "@/validate";

type Conn =
  | { phase: "off" }
  | { phase: "checking" }
  | { phase: "on"; email: string; token: string };

type LiveState =
  | { phase: "idle" }
  | { phase: "loading" }
  | { phase: "ready"; cards: ActiveCard[] }
  | { phase: "error"; message: string };

type ToastState = { tone: "ok" | "bad"; text: string } | null;

export function App() {
  const [conn, setConn] = useState<Conn>({ phase: "off" });
  const [draft, setDraft] = useState<Draft>(() => defaultDraft("trending_hero"));
  const [errors, setErrors] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [live, setLive] = useState<LiveState>({ phase: "idle" });
  const [liveTick, setLiveTick] = useState(0);
  const [recent, setRecent] = useState<RecentEntry[]>([]);
  const [connectOpen, setConnectOpen] = useState(false);
  const [connectBusy, setConnectBusy] = useState(false);
  const [connectError, setConnectError] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState>(null);
  const [pendingDown, setPendingDown] = useState<ActiveCard | null>(null);
  const [takingDown, setTakingDown] = useState(false);
  const [hasStored, setHasStored] = useState(false);

  const showToast = useCallback((next: ToastState) => {
    setToast(next);
  }, []);

  /**
   * A 401/403 from an admin call mid-session means the token was revoked or
   * rotated. Drop the stored token and go back to the gate instead of leaving
   * the panel showing "Connected" while every action fails. Returns true if handled.
   */
  const handleAuthLoss = useCallback((err: unknown): boolean => {
    if (!isApiError(err) || (err.status !== 401 && err.status !== 403)) return false;
    clearToken();
    setHasStored(false);
    setConn({ phase: "off" });
    setConnectOpen(false);
    setConnectError("Your token stopped working. It may have been revoked or changed — ask your developer for a new one.");
    return true;
  }, []);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 3200);
    return () => window.clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    setRecent(readRecent());
    const stored = readToken();
    setHasStored(!!stored);
    if (!stored) return;
    let cancelled = false;
    setConn({ phase: "checking" });
    getMe(stored.token)
      .then((me) => {
        if (!cancelled) setConn({ phase: "on", email: me.email, token: stored.token });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setConn({ phase: "off" });
        // Server rejected the saved token → it's dead, forget it.
        // Network failure → keep it; the API may just be down for a moment.
        if (isApiError(err) && (err.status === 401 || err.status === 403)) {
          clearToken();
          setHasStored(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const token = conn.phase === "on" ? conn.token : null;

  useEffect(() => {
    if (!token) {
      setLive({ phase: "idle" });
      return;
    }
    let cancelled = false;
    setLive({ phase: "loading" });
    listActive(token)
      .then((cards) => {
        if (!cancelled) setLive({ phase: "ready", cards });
      })
      .catch((err: unknown) => {
        if (cancelled || handleAuthLoss(err)) return;
        setLive({ phase: "error", message: explainError(err).message });
      });
    return () => {
      cancelled = true;
    };
  }, [token, liveTick, handleAuthLoss]);

  const prepared = useMemo(() => prepare(draft), [draft]);
  const sql = prepared.errors.length === 0 ? buildInsert(prepared.input) : null;

  const bySlot = useMemo(() => {
    const map = new Map<Slot, ActiveCard>();
    if (live.phase !== "ready") return map;
    for (const card of live.cards) {
      if (card && isSlot(card.slot)) map.set(card.slot, card);
    }
    return map;
  }, [live]);

  const liveSlots = useMemo(() => new Set(bySlot.keys()), [bySlot]);

  function selectSlot(slot: Slot) {
    setDraft((current) => (current.slot === slot ? current : defaultDraft(slot)));
    setErrors([]);
  }

  function patch(partial: Partial<Draft>) {
    setDraft((current) => ({ ...current, ...partial }));
  }

  async function save() {
    const { input, errors: nextErrors } = prepare(draft);
    if (nextErrors.length > 0) {
      setErrors(nextErrors);
      showToast({ tone: "bad", text: nextErrors[0] ?? "Check the form." });
      return;
    }
    setErrors([]);
    if (conn.phase !== "on") {
      setConnectError(null);
      setConnectOpen(true);
      return;
    }
    setSaving(true);
    setErrors([]);
    try {
      await createCard(conn.token, input);
      setRecent(pushRecent(input));
      showToast({ tone: "ok", text: `Live on Lokips — ${SLOTS[input.slot].label}` });
      setLiveTick((tick) => tick + 1);
    } catch (err: unknown) {
      if (handleAuthLoss(err)) return;
      const explained = explainError(err);
      const lines = explained.details.length > 0 ? explained.details : [explained.message];
      setErrors(lines);
      showToast({ tone: "bad", text: explained.message });
      if (isApiError(err) && err.status === 404) setLiveTick((tick) => tick + 1);
    } finally {
      setSaving(false);
    }
  }

  async function submitToken(value: string, remember: boolean) {
    const trimmed = value.trim();
    if (!trimmed) {
      setConnectError("Token missing.");
      return;
    }
    setConnectBusy(true);
    setConnectError(null);
    try {
      const me = await getMe(trimmed);
      writeToken(trimmed, remember);
      setHasStored(true);
      setConn({ phase: "on", email: me.email, token: trimmed });
      setConnectOpen(false);
      setLiveTick((tick) => tick + 1);
    } catch (err: unknown) {
      setConnectError(explainError(err).message);
    } finally {
      setConnectBusy(false);
    }
  }

  function disconnect() {
    clearToken();
    setHasStored(false);
    setConn({ phase: "off" });
    setConnectOpen(false);
    setConnectError(null);
    showToast({ tone: "ok", text: "Disconnected." });
  }

  async function confirmTakeDown() {
    if (!pendingDown || conn.phase !== "on") return;
    setTakingDown(true);
    try {
      await takeDown(conn.token, pendingDown.id);
      setPendingDown(null);
      showToast({ tone: "ok", text: "Taken down." });
      setLiveTick((tick) => tick + 1);
    } catch (err: unknown) {
      if (handleAuthLoss(err)) {
        setPendingDown(null);
        return;
      }
      const explained = explainError(err);
      showToast({ tone: "bad", text: explained.message });
      if (isApiError(err) && err.status === 404) {
        setPendingDown(null);
        setLiveTick((tick) => tick + 1);
      }
    } finally {
      setTakingDown(false);
    }
  }

  async function copySql() {
    if (!sql) return;
    try {
      await navigator.clipboard.writeText(sql);
      showToast({ tone: "ok", text: "SQL copied." });
    } catch {
      showToast({ tone: "bad", text: "Couldn’t copy. Select the statement instead." });
    }
  }

  // Auth guard: until a token checks out, the gate is the whole page — none
  // of the panel (form, preview, live cards, SQL fallback) renders.
  if (conn.phase !== "on") {
    return (
      <>
        <TokenGate
          checking={conn.phase === "checking"}
          busy={connectBusy}
          error={connectError}
          onSubmit={(value, remember) => void submitToken(value, remember)}
        />
        {toast ? <Toast tone={toast.tone} text={toast.text} /> : null}
      </>
    );
  }

  return (
    <div className="lp-app">
      <Header
        email={conn.phase === "on" ? conn.email : null}
        checking={conn.phase === "checking"}
        onSettings={() => {
          setConnectError(null);
          setConnectOpen(true);
        }}
      />
      <main>
        <LayoutBanner active={draft.slot} live={liveSlots} onSelect={selectSlot} />
        <div className="lp-columns">
          <div className="lp-stack">
            <section className="lp-card">
              <CardForm
                draft={draft}
                errors={errors}
                saving={saving}
                onPatch={patch}
                onSave={() => {
                  void save();
                }}
                onClear={() => {
                  setDraft(defaultDraft(draft.slot));
                  setErrors([]);
                }}
              />
            </section>
          </div>
          <div className="lp-stack">
            <PhonePreview draft={draft} />
            <LiveNow
              connected={conn.phase === "on"}
              loading={live.phase === "loading"}
              error={live.phase === "error" ? live.message : null}
              bySlot={bySlot}
              busyId={takingDown && pendingDown ? pendingDown.id : null}
              onFill={selectSlot}
              onReplace={(card) => {
                setDraft(draftFromInput(card));
                setErrors([]);
              }}
              onTakeDown={setPendingDown}
              onRefresh={() => setLiveTick((tick) => tick + 1)}
            />
            <RecentList
              items={recent}
              onReuse={(entry) => {
                setDraft(draftFromInput(entry.input));
                setErrors([]);
              }}
            />
          </div>
        </div>
        <SqlFallback sql={sql} onCopy={() => void copySql()} />
      </main>
      <ConnectModal
        open={connectOpen}
        busy={connectBusy}
        error={connectError}
        canDisconnect={conn.phase === "on" || hasStored}
        onClose={() => {
          if (!connectBusy) setConnectOpen(false);
        }}
        onDisconnect={disconnect}
        onSubmit={(value, remember) => void submitToken(value, remember)}
      />
      {pendingDown ? (
        <ConfirmDialog
          title="Take this card down?"
          body="It will disappear from the Lokips app."
          confirmLabel="Take down"
          busy={takingDown}
          onConfirm={() => void confirmTakeDown()}
          onCancel={() => {
            if (!takingDown) setPendingDown(null);
          }}
        />
      ) : null}
      {toast ? <Toast tone={toast.tone} text={toast.text} /> : null}
    </div>
  );
}
