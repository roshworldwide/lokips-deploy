import { useEffect, useState, type FormEvent } from "react";
import { kindLabel, SLOTS } from "@/slots";
import type { BadgeColor, Draft, Kind } from "@/types";

type CardFormProps = {
  draft: Draft;
  errors: string[];
  saving: boolean;
  onPatch: (patch: Partial<Draft>) => void;
  onSave: () => void;
  onClear: () => void;
};

const COLORS: { id: BadgeColor; label: string }[] = [
  { id: "blue", label: "Blue" },
  { id: "dark", label: "Dark" },
  { id: "red", label: "Red" },
];

export function CardForm({ draft, errors, saving, onPatch, onSave, onClear }: CardFormProps) {
  const cfg = SLOTS[draft.slot];
  const row = cfg.preview === "row";
  const locked = cfg.kinds.length === 1;
  const [chipDraft, setChipDraft] = useState("");

  useEffect(() => {
    setChipDraft("");
  }, [draft.slot]);

  function submit(event: FormEvent) {
    event.preventDefault();
    onSave();
  }

  function addChip() {
    const value = chipDraft.trim();
    if (!value || draft.chips.length >= 4) return;
    onPatch({ chips: [...draft.chips, value] });
    setChipDraft("");
  }

  const badgeLen = draft.badge_label.length;
  const headlineLen = draft.headline.length;

  return (
    <form onSubmit={submit}>
      <div className="lp-form-head">
        <h2 className="lp-section-title">{cfg.label}</h2>
        <p className="lp-hint">{cfg.hint}</p>
      </div>

      <div className="lp-field">
        <span className="lp-field-label">Card type</span>
        {locked ? (
          <p className="lp-kind lp-locked">{kindLabel(draft.kind)} · locked for this slot</p>
        ) : (
          <div className="lp-choice" role="radiogroup" aria-label="Card type">
            {cfg.kinds.map((kind) => (
              <button
                key={kind}
                type="button"
                role="radio"
                className="lp-kind"
                aria-checked={draft.kind === kind}
                data-testid={`kind-${kind}`}
                onClick={() => onPatch({ kind: kind satisfies Kind })}
              >
                {kindLabel(kind)}
              </button>
            ))}
          </div>
        )}
      </div>

      <div className="lp-field">
        <div className="lp-field-head">
          <label htmlFor="lp-badge">{row ? "Source · time (shown above title)" : "Badge label"}</label>
          <span className={badgeLen > 32 ? "lp-count lp-count-over" : "lp-count"}>
            {badgeLen}/32
          </span>
        </div>
        <input
          id="lp-badge"
          className="lp-input"
          value={draft.badge_label}
          onChange={(event) => onPatch({ badge_label: event.target.value })}
        />
      </div>

      {row ? null : (
        <div className="lp-field">
          <span className="lp-field-label">Badge colour</span>
          <div className="lp-choice" role="radiogroup" aria-label="Badge colour">
            {COLORS.map((color) => (
              <button
                key={color.id}
                type="button"
                role="radio"
                className="lp-color"
                aria-checked={draft.badge_color === color.id}
                onClick={() => onPatch({ badge_color: color.id })}
              >
                <span className={`lp-swatch lp-swatch-${color.id}`} aria-hidden="true" />
                {color.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="lp-field">
        <div className="lp-field-head">
          <label htmlFor="lp-headline">Headline</label>
          <span className={headlineLen > 160 ? "lp-count lp-count-over" : "lp-count"}>
            {headlineLen}/160
          </span>
        </div>
        <textarea
          id="lp-headline"
          className="lp-textarea"
          value={draft.headline}
          data-testid="headline"
          onChange={(event) => onPatch({ headline: event.target.value })}
        />
      </div>

      {draft.kind === "topic_broadcast" ? (
        <div className="lp-field">
          <label htmlFor="lp-hashtag">Hashtag</label>
          <input
            id="lp-hashtag"
            className="lp-input"
            value={draft.hashtag}
            placeholder="topic"
            data-testid="hashtag"
            onChange={(event) => onPatch({ hashtag: event.target.value })}
            onBlur={() => {
              if (!draft.hashtag.trim()) return;
              const body = draft.hashtag.trim().replace(/^#+/, "");
              if (body) onPatch({ hashtag: `#${body}` });
            }}
          />
        </div>
      ) : null}

      {draft.kind === "external_article" ? (
        <>
          <div className="lp-field">
            <label htmlFor="lp-url">Article URL</label>
            <input
              id="lp-url"
              className="lp-input"
              inputMode="url"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              value={draft.article_url}
              placeholder="Link to the article"
              data-testid="article-url"
              onChange={(event) => onPatch({ article_url: event.target.value })}
            />
          </div>
          <div className="lp-field">
            <label htmlFor="lp-source">Article source</label>
            <input
              id="lp-source"
              className="lp-input"
              value={draft.article_source}
              placeholder="Publisher"
              data-testid="article-source"
              onChange={(event) => onPatch({ article_source: event.target.value })}
            />
          </div>
        </>
      ) : null}

      {row ? null : (
        <div className="lp-field">
          <span className="lp-field-label">Chips</span>
          {draft.chips.length > 0 ? (
            <div className="lp-chips">
              {draft.chips.map((chip, index) => (
                <span key={`${chip}-${index}`} className="lp-chip-edit">
                  {chip}
                  <button
                    type="button"
                    className="lp-chip-x"
                    aria-label={`Remove ${chip}`}
                    onClick={() => onPatch({ chips: draft.chips.filter((_, i) => i !== index) })}
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          ) : (
            <p className="lp-meta">Optional. Up to 4.</p>
          )}
          {draft.chips.length < 4 ? (
            <div className="lp-chip-add">
              <input
                className="lp-input"
                value={chipDraft}
                placeholder="Add a chip"
                aria-label="Add a chip"
                onChange={(event) => setChipDraft(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    addChip();
                  }
                }}
              />
              <button type="button" className="lp-btn lp-btn-ghost" onClick={addChip}>
                Add
              </button>
            </div>
          ) : null}
        </div>
      )}

      <div className="lp-field">
        <label htmlFor="lp-count">Post count</label>
        <input
          id="lp-count"
          className="lp-input"
          inputMode="numeric"
          value={draft.post_count}
          data-testid="post-count"
          onChange={(event) => onPatch({ post_count: event.target.value })}
        />
      </div>

      {row ? null : (
        <div className="lp-field">
          <label htmlFor="lp-cta">Button label</label>
          <input
            id="lp-cta"
            className="lp-input"
            value={draft.cta_label}
            data-testid="cta-label"
            onChange={(event) => onPatch({ cta_label: event.target.value })}
          />
        </div>
      )}

      <div className="lp-field">
        <label htmlFor="lp-expires">Expiry</label>
        <input
          id="lp-expires"
          className="lp-input"
          type="datetime-local"
          value={draft.expires_local}
          onChange={(event) => onPatch({ expires_local: event.target.value })}
        />
        <p className="lp-meta">Optional. Leave empty to keep the card up until you take it down.</p>
      </div>

      {errors.length > 0 ? (
        <div className="lp-errors" role="alert" data-testid="form-errors">
          Couldn’t save this card.
          <ul>
            {errors.map((error) => (
              <li key={error}>{error}</li>
            ))}
          </ul>
        </div>
      ) : null}

      <div className="lp-actions">
        <button type="submit" className="lp-btn lp-btn-primary" disabled={saving} data-testid="save">
          {saving ? "Saving…" : "Save to Lokips"}
        </button>
        <button type="button" className="lp-btn lp-btn-ghost" onClick={onClear} disabled={saving}>
          Clear form
        </button>
      </div>
    </form>
  );
}
