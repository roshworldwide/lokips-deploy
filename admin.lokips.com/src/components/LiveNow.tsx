import { sinceLabel } from "@/format";
import { SLOT_LIST } from "@/slots";
import type { ActiveCard, Slot } from "@/types";

type LiveNowProps = {
  connected: boolean;
  loading: boolean;
  error: string | null;
  bySlot: ReadonlyMap<Slot, ActiveCard>;
  busyId: number | null;
  onFill: (slot: Slot) => void;
  onReplace: (card: ActiveCard) => void;
  onTakeDown: (card: ActiveCard) => void;
  onRefresh: () => void;
};

function meta(card: ActiveCard): string {
  if (card.kind === "topic_broadcast") return card.hashtag ?? "";
  return card.article_source || card.badge_label;
}

export function LiveNow({
  connected,
  loading,
  error,
  bySlot,
  busyId,
  onFill,
  onReplace,
  onTakeDown,
  onRefresh,
}: LiveNowProps) {
  return (
    <section className="lp-card" aria-label="Live on Lokips right now">
      <div className="lp-toolbar">
        <h2 className="lp-section-title">Live on Lokips right now</h2>
        <button type="button" className="lp-btn lp-btn-quiet" onClick={onRefresh} disabled={!connected || loading}>
          Refresh
        </button>
      </div>
      {!connected ? <p className="lp-status-line">Connect to load what’s actually live.</p> : null}
      {connected && loading ? <p className="lp-status-line">Loading…</p> : null}
      {connected && error ? <p className="lp-errors">{error}</p> : null}
      {connected && !loading && !error ? (
        <div className="lp-live-list">
          {SLOT_LIST.map((cfg) => {
            const card = bySlot.get(cfg.id);
            return (
              <div key={cfg.id} className="lp-live-row" data-testid={`live-${cfg.id}`}>
                <div>
                  <p className="lp-meta">{cfg.label}</p>
                  {card ? (
                    <>
                      <p className="lp-row-title-sm">{card.headline}</p>
                      <p className="lp-meta">
                        {meta(card)}
                        {card.created_at ? ` · since ${sinceLabel(card.created_at)}` : ""}
                      </p>
                    </>
                  ) : (
                    <p className="lp-empty">— empty —</p>
                  )}
                </div>
                <div className="lp-row-actions">
                  {card ? (
                    <>
                      <button type="button" className="lp-btn lp-btn-quiet" onClick={() => onReplace(card)}>
                        Replace
                      </button>
                      <button
                        type="button"
                        className="lp-btn lp-btn-danger"
                        disabled={busyId === card.id}
                        onClick={() => onTakeDown(card)}
                      >
                        {busyId === card.id ? "Taking down…" : "Take down"}
                      </button>
                    </>
                  ) : (
                    <button type="button" className="lp-btn lp-btn-quiet" onClick={() => onFill(cfg.id)} data-testid={`fill-${cfg.id}`}>
                      Fill
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : null}
    </section>
  );
}
