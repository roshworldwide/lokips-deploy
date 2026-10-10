import { badgePulses, formatCount, parseCount } from "@/format";
import { normalizeHashtag } from "@/validate";
import { SLOTS } from "@/slots";
import type { Draft } from "@/types";

type PhonePreviewProps = {
  draft: Draft;
};

function ExternalIcon() {
  return (
    <svg className="lp-ext" width="16" height="16" viewBox="0 0 24 24" aria-hidden="true">
      <path
        d="M14 5h5v5M19 5l-9 9M19 13v6a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h6"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function PhonePreview({ draft }: PhonePreviewProps) {
  const cfg = SLOTS[draft.slot];
  const posts = `${formatCount(parseCount(draft.post_count))} posts on Lokips`;
  const headline = draft.headline.trim();
  const hashtag = normalizeHashtag(draft.hashtag);
  const url = draft.article_url.trim();
  const tap =
    draft.kind === "topic_broadcast"
      ? hashtag
        ? `Tap → opens the ${hashtag} feed`
        : "Tap → opens this hashtag's feed"
      : `Tap → opens ${url || "the article"}`;

  return (
    <section className="lp-card" aria-label="Preview">
      <div className="lp-toolbar">
        <h2 className="lp-section-title">Preview</h2>
      </div>
      <div className="lp-phone-wrap" data-testid="preview">
        <div className="lp-phone">
          <div className="lp-phone-screen">
            {cfg.preview === "hero" ? (
              <>
                <div className="lp-hero-top">
                  {draft.badge_label.trim() ? (
                    <span className={`lp-badge lp-badge-${draft.badge_color}`}>
                      {badgePulses(draft.badge_label) ? <span className="lp-dot" aria-hidden="true" /> : null}
                      {draft.badge_label}
                    </span>
                  ) : (
                    <span />
                  )}
                  <span className="lp-posts" data-testid="preview-count">{posts}</span>
                </div>
                <p className={headline ? "lp-headline" : "lp-headline is-empty"}>{headline || "Headline"}</p>
                <div className="lp-preview-bottom">
                  {draft.chips.filter((chip) => chip.trim()).map((chip, index) => (
                    <span key={`${chip}-${index}`} className="lp-preview-chip">
                      {chip}
                    </span>
                  ))}
                  <span className="lp-preview-cta">{draft.cta_label.trim() || "Button"}</span>
                </div>
              </>
            ) : (
              <>
                <p className={draft.badge_label.trim() ? "lp-kicker-preview" : "lp-kicker-preview is-empty"}>
                  {draft.badge_label.trim() || "Source · time"}
                </p>
                <p className={headline ? "lp-row-title" : "lp-row-title is-empty"}>{headline || "Headline"}</p>
                <div className="lp-row-foot">
                  <span className="lp-posts" data-testid="preview-count">{posts}</span>
                  <ExternalIcon />
                </div>
                <div className="lp-ghost">
                  <p>Next feature</p>
                  <p>User posts tagged #news continue below</p>
                </div>
              </>
            )}
          </div>
        </div>
        <p className="lp-tap">{tap}</p>
      </div>
    </section>
  );
}
