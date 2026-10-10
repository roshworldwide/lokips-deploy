import { SLOTS, type SlotConfig } from "@/slots";
import type { Slot } from "@/types";

type LayoutBannerProps = {
  active: Slot;
  live: ReadonlySet<Slot>;
  onSelect: (slot: Slot) => void;
};

function Mini({
  cfg,
  active,
  live,
  onSelect,
}: {
  cfg: SlotConfig;
  active: Slot;
  live: ReadonlySet<Slot>;
  onSelect: (slot: Slot) => void;
}) {
  const on = cfg.id === active;
  const isLive = live.has(cfg.id);
  return (
    <button
      type="button"
      className={`lp-map-slot${on ? " is-on" : ""}${isLive ? " is-live" : ""}`}
      aria-pressed={on}
      aria-label={isLive ? `${cfg.label} (live)` : cfg.label}
      data-testid={`slot-${cfg.id}`}
      onClick={() => onSelect(cfg.id)}
    >
      {cfg.short}
    </button>
  );
}

export function LayoutBanner({ active, live, onSelect }: LayoutBannerProps) {
  return (
    <section className="lp-card" aria-label="Layout you're filling">
      <p className="lp-kicker">Layout you're filling</p>
      <h1 className="lp-section-title">Trending and News</h1>
      <p className="lp-section-copy">
        Tap a slot, write the card, save. It replaces whatever is live in that slot. A green
        dot means the slot is live now.
      </p>
      <div className="lp-map">
        <div className="lp-map-col">
          <p className="lp-map-label">Trending tab</p>
          <div className="lp-map-stack">
            <Mini cfg={SLOTS.trending_hero} active={active} live={live} onSelect={onSelect} />
          </div>
        </div>
        <div className="lp-map-col">
          <p className="lp-map-label">News tab</p>
          <div className="lp-map-heroes">
            <Mini cfg={SLOTS.news_hero_1} active={active} live={live} onSelect={onSelect} />
            <Mini cfg={SLOTS.news_hero_2} active={active} live={live} onSelect={onSelect} />
          </div>
          <div className="lp-map-features">
            <Mini cfg={SLOTS.news_feature_1} active={active} live={live} onSelect={onSelect} />
            <Mini cfg={SLOTS.news_feature_2} active={active} live={live} onSelect={onSelect} />
            <Mini cfg={SLOTS.news_feature_3} active={active} live={live} onSelect={onSelect} />
          </div>
        </div>
      </div>
    </section>
  );
}
