import { sinceLabel } from "@/format";
import { SLOTS } from "@/slots";
import type { RecentEntry } from "@/types";

type RecentListProps = {
  items: RecentEntry[];
  onReuse: (entry: RecentEntry) => void;
};

export function RecentList({ items, onReuse }: RecentListProps) {
  return (
    <section className="lp-card" aria-label="Recently saved from this device">
      <h2 className="lp-section-title">Recently saved from this device</h2>
      {items.length === 0 ? (
        <p className="lp-status-line">Nothing saved from this device yet.</p>
      ) : (
        <div className="lp-recent-list">
          {items.map((entry, index) => {
            const label = SLOTS[entry.input.slot]?.label ?? entry.input.slot;
            return (
              <div key={`${entry.savedAt}-${index}`} className="lp-recent-row">
                <div>
                  <p className="lp-meta">
                    {label} · {sinceLabel(entry.savedAt)}
                  </p>
                  <p className="lp-row-title-sm">{entry.input.headline}</p>
                </div>
                <div className="lp-row-actions">
                  <button type="button" className="lp-btn lp-btn-quiet" onClick={() => onReuse(entry)}>
                    Reuse
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
